import { IBrokerAdapter, Candle, OrderRequest, OrderResult, Position } from './types';
import { fetchIndiaHistoricalCandles as fetchRealHistoricalCandles } from '../india/marketFeed';

const DEFAULT_UPSTOX_INSTRUMENTS: Record<string, string> = {
  NIFTY: 'NSE_INDEX|Nifty 50',
  BANKNIFTY: 'NSE_INDEX|Nifty Bank',
  FINNIFTY: 'NSE_INDEX|Nifty Fin Service',
  INDIAVIX: 'NSE_INDEX|India VIX',
  RELIANCE: 'NSE_EQ|INE002A01018',
  TCS: 'NSE_EQ|INE467B01029',
  HDFCBANK: 'NSE_EQ|INE040A01034',
  INFY: 'NSE_EQ|INE009A01021',
  ICICIBANK: 'NSE_EQ|INE090A01021',
  SBIN: 'NSE_EQ|INE062A01020',
};

/**
 * Upstox v2/v3 Broker & Market Data Adapter
 * Aligns with AI-QUANT-INDIA architecture: read-only by default unless live execution is explicitly permitted.
 */
export class UpstoxAdapter implements IBrokerAdapter {
  name = 'UPSTOX' as const;
  private accessToken: string;
  private baseUrl: string;
  private liveEnabled: boolean;

  constructor(accessToken?: string, baseUrl?: string, liveEnabled: boolean = false) {
    this.accessToken = accessToken || process.env.UPSTOX_ACCESS_TOKEN || '';
    this.baseUrl = (baseUrl || process.env.UPSTOX_API_BASE_URL || 'https://api.upstox.com').replace(/\/$/, '');
    this.liveEnabled = liveEnabled || process.env.LIVE_TRADING_ENABLED === 'true';
  }

  private resolveInstrumentKey(symbol: string): string {
    const clean = symbol.toUpperCase().replace('.NS', '').trim();
    return DEFAULT_UPSTOX_INSTRUMENTS[clean] || `NSE_EQ|${clean}`;
  }

  async testConnection() {
    if (!this.accessToken) {
      return {
        success: false,
        message: 'Upstox Access Token missing. Generate OAuth token in Upstox Developer Console.',
        accountStatus: 'DISCONNECTED' as const,
      };
    }
    try {
      const res = await fetch(`${this.baseUrl}/v2/user/profile`, {
        headers: {
          Accept: 'application/json',
          Authorization: `Bearer ${this.accessToken}`,
        },
      });
      const json = await res.json();
      if (!res.ok || json.status !== 'success') {
        return {
          success: false,
          message: json?.errors?.[0]?.message || `Upstox Error HTTP ${res.status}`,
          accountStatus: 'DISCONNECTED' as const,
        };
      }

      // Fetch available margin read-only
      let bal = 0;
      try {
        const fundsRes = await fetch(`${this.baseUrl}/v2/user/get-funds-and-margin`, {
          headers: {
            Accept: 'application/json',
            Authorization: `Bearer ${this.accessToken}`,
          },
        });
        const fundsJson = await fundsRes.json();
        bal = Number(fundsJson?.data?.equity?.available_margin || 0);
      } catch {
        bal = 0;
      }

      return {
        success: true,
        message: `Connected to Upstox (${json?.data?.user_name || 'Verified'}) • Mode: ${this.liveEnabled ? 'LIVE ELIGIBLE' : 'READ-ONLY RESEARCH'
          }`,
        balance: bal,
        currency: 'INR',
        balanceDisplay: `₹${bal.toLocaleString('en-IN')}`,
        accountStatus: 'CONNECTED' as const,
      };
    } catch (err: any) {
      return {
        success: false,
        message: `Upstox connection failed: ${err?.message || 'Network error'}`,
        accountStatus: 'DISCONNECTED' as const,
      };
    }
  }

  async getLatestCandles(symbol: string, timeframe: string = '5m', count: number = 150): Promise<Candle[]> {
    if (this.accessToken) {
      try {
        const key = encodeURIComponent(this.resolveInstrumentKey(symbol));
        const unit = timeframe === '1h' ? 'minutes' : 'minutes';
        const intervalMap: Record<string, string> = {
          '1m': '1minute',
          '5m': '5minute',
          '15m': '15minute',
          '30m': '30minute',
          '1h': '60minute',
        };
        const tfStr = intervalMap[timeframe] || '5minute';
        const res = await fetch(`${this.baseUrl}/v2/historical-candle/intraday/${key}/${tfStr}`, {
          headers: {
            Accept: 'application/json',
            Authorization: `Bearer ${this.accessToken}`,
          },
        });
        const json = await res.json();
        const rows = json?.data?.candles;
        if (Array.isArray(rows) && rows.length > 0 && unit) {
          const parsed: Candle[] = rows
            .map((r: any[]) => ({
              timestamp: new Date(r[0]).getTime(),
              open: Number(r[1]),
              high: Number(r[2]),
              low: Number(r[3]),
              close: Number(r[4]),
              volume: Number(r[5] || 0),
            }))
            .sort((a, b) => a.timestamp - b.timestamp);
          return parsed.slice(-count);
        }
      } catch {
        // Fallback to Yahoo Finance real NSE historical data
      }
    }

    const { candles } = await fetchRealHistoricalCandles(symbol, timeframe, 5);
    return candles.slice(-count);
  }

  async placeOrder(order: OrderRequest): Promise<OrderResult> {
    if (order.paperTrade || !this.liveEnabled) {
      const candles = await this.getLatestCandles(order.symbol, '5m', 5);
      const refPrice = order.price || candles[candles.length - 1]?.close || 0;
      if (!refPrice) {
        return {
          success: false,
          symbol: order.symbol,
          side: order.side,
          price: 0,
          quantity: order.quantity,
          status: 'REJECTED',
          message: 'No live reference quote available for Upstox paper simulation.',
        };
      }
      return {
        success: true,
        orderId: `UPSTOX-PAPER-${Date.now()}`,
        symbol: order.symbol,
        side: order.side,
        price: refPrice,
        quantity: order.quantity,
        status: 'FILLED',
        message: 'Upstox Research/Paper Sandbox Fill (live order routing locked by policy)',
      };
    }

    if (!this.accessToken) {
      return {
        success: false,
        symbol: order.symbol,
        side: order.side,
        price: 0,
        quantity: order.quantity,
        status: 'REJECTED',
        message: 'Missing Upstox Access Token for live execution.',
      };
    }

    try {
      const res = await fetch(`${this.baseUrl}/v2/order/place`, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.accessToken}`,
        },
        body: JSON.stringify({
          quantity: order.quantity,
          product: 'I',
          validity: 'DAY',
          price: order.orderType === 'LIMIT' ? order.price || 0 : 0,
          instrument_token: this.resolveInstrumentKey(order.symbol),
          order_type: order.orderType,
          transaction_type: order.side,
          disclosed_quantity: 0,
          trigger_price: 0,
          is_amo: false,
        }),
      });
      const data = await res.json();
      if (!res.ok || data.status !== 'success') {
        return {
          success: false,
          symbol: order.symbol,
          side: order.side,
          price: 0,
          quantity: order.quantity,
          status: 'REJECTED',
          message: data?.errors?.[0]?.message || 'Upstox order rejected',
        };
      }
      return {
        success: true,
        orderId: data?.data?.order_id || `UPSTOX-${Date.now()}`,
        symbol: order.symbol,
        side: order.side,
        price: order.price || 0,
        quantity: order.quantity,
        status: 'FILLED',
        message: 'Executed via Upstox v2 API',
      };
    } catch (err: any) {
      return {
        success: false,
        symbol: order.symbol,
        side: order.side,
        price: 0,
        quantity: order.quantity,
        status: 'REJECTED',
        message: err?.message || 'Upstox execution error',
      };
    }
  }

  async getPositions(): Promise<Position[]> {
    if (!this.accessToken) return [];
    try {
      const res = await fetch(`${this.baseUrl}/v2/portfolio/short-term-positions`, {
        headers: {
          Accept: 'application/json',
          Authorization: `Bearer ${this.accessToken}`,
        },
      });
      const json = await res.json();
      if (!res.ok || !Array.isArray(json?.data)) return [];
      return json.data
        .filter((p: any) => Number(p.quantity) !== 0)
        .map((p: any) => ({
          symbol: p.tradingsymbol || p.instrument_token,
          side: Number(p.quantity) > 0 ? ('BUY' as const) : ('SELL' as const),
          quantity: Math.abs(Number(p.quantity)),
          averagePrice: Number(p.average_price || 0),
          currentPrice: Number(p.last_price || 0),
          unrealizedPnl: Number(p.unrealised || 0),
        }));
    } catch {
      return [];
    }
  }
}
