import { IBrokerAdapter, Candle, OrderRequest, OrderResult, Position } from './types';
import { fetchIndiaHistoricalCandles as fetchRealHistoricalCandles } from '../india/marketFeed';

/**
 * Zerodha Kite Connect v3 Adapter (https://kite.trade/docs/connect/v3/)
 * Enforces paper-first default unless order.paperTrade === false AND LIVE_TRADING_ENABLED === 'true'.
 */
export class ZerodhaAdapter implements IBrokerAdapter {
  name = 'ZERODHA' as const;
  private apiKey: string;
  private accessToken: string;
  private baseUrl = 'https://api.kite.trade';

  constructor(apiKey?: string, accessToken?: string) {
    this.apiKey = apiKey || process.env.ZERODHA_API_KEY || '';
    this.accessToken = accessToken || process.env.ZERODHA_ACCESS_TOKEN || '';
  }

  private headers() {
    return {
      'X-Kite-Version': '3',
      Authorization: `token ${this.apiKey}:${this.accessToken}`,
    };
  }

  async testConnection() {
    if (!this.apiKey || !this.accessToken) {
      return {
        success: false,
        message: 'Zerodha Kite API Key or Access Token missing.',
        accountStatus: 'DISCONNECTED' as const,
      };
    }

    try {
      const profRes = await fetch(`${this.baseUrl}/user/profile`, {
        headers: this.headers(),
        signal: AbortSignal.timeout(7000),
      });
      const prof = await profRes.json();
      if (!profRes.ok || prof.status !== 'success') {
        return {
          success: false,
          message: prof?.message || `Zerodha Error HTTP ${profRes.status}`,
          accountStatus: 'DISCONNECTED' as const,
        };
      }

      let netBal = 0;
      try {
        const mRes = await fetch(`${this.baseUrl}/user/margins`, { headers: this.headers() });
        const mJson = await mRes.json();
        netBal = Number(mJson?.data?.equity?.net || 0);
      } catch {}

      return {
        success: true,
        message: `Connected to Zerodha Kite (${prof?.data?.user_name || 'Verified'})`,
        balance: netBal,
        currency: 'INR',
        balanceDisplay: `₹${netBal.toLocaleString('en-IN')}`,
        accountStatus: 'CONNECTED' as const,
      };
    } catch (err: any) {
      return {
        success: false,
        message: `Zerodha connection failed: ${err?.message || 'Network error'}`,
        accountStatus: 'DISCONNECTED' as const,
      };
    }
  }

  async getLatestCandles(symbol: string, timeframe: string = '5m', count: number = 150): Promise<Candle[]> {
    const { candles } = await fetchRealHistoricalCandles(symbol, timeframe, 5);
    return candles.slice(-count);
  }

  async placeOrder(order: OrderRequest): Promise<OrderResult> {
    const liveAllowed = process.env.LIVE_TRADING_ENABLED === 'true';
    if (order.paperTrade || !liveAllowed) {
      const candles = await this.getLatestCandles(order.symbol, '5m', 3);
      const refPrice = order.price || candles[candles.length - 1]?.close || 0;
      if (!refPrice) {
        return {
          success: false,
          symbol: order.symbol,
          side: order.side,
          price: 0,
          quantity: order.quantity,
          status: 'REJECTED',
          message: 'No live reference quote available for Zerodha paper simulation.',
        };
      }
      return {
        success: true,
        orderId: `KITE-PAPER-${Date.now()}`,
        symbol: order.symbol,
        side: order.side,
        price: refPrice,
        quantity: order.quantity,
        status: 'FILLED',
        message: 'Zerodha Kite Paper Simulation Fill (live routing disabled by default)',
      };
    }

    if (!this.apiKey || !this.accessToken) {
      return {
        success: false,
        symbol: order.symbol,
        side: order.side,
        price: 0,
        quantity: order.quantity,
        status: 'REJECTED',
        message: 'Zerodha Kite credentials missing for live execution.',
      };
    }

    try {
      const body = new URLSearchParams({
        exchange: 'NSE',
        tradingsymbol: order.symbol.toUpperCase().replace('.NS', ''),
        transaction_type: order.side,
        quantity: String(order.quantity),
        product: 'MIS',
        order_type: order.orderType,
        validity: 'DAY',
        tag: `MYALGO_${Date.now().toString(36).slice(-6)}`,
      });
      if (order.orderType === 'LIMIT' && order.price) {
        body.set('price', String(order.price));
      }

      const res = await fetch(`${this.baseUrl}/orders/regular`, {
        method: 'POST',
        headers: {
          ...this.headers(),
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: body.toString(),
      });
      const json = await res.json();
      if (!res.ok || json.status !== 'success') {
        return {
          success: false,
          symbol: order.symbol,
          side: order.side,
          price: 0,
          quantity: order.quantity,
          status: 'REJECTED',
          message: json?.message || 'Zerodha Kite order rejected',
        };
      }
      return {
        success: true,
        orderId: json?.data?.order_id || `KITE-${Date.now()}`,
        symbol: order.symbol,
        side: order.side,
        price: order.price || 0,
        quantity: order.quantity,
        status: 'FILLED',
        message: 'Executed via Zerodha Kite Connect v3',
      };
    } catch (err: any) {
      return {
        success: false,
        symbol: order.symbol,
        side: order.side,
        price: 0,
        quantity: order.quantity,
        status: 'REJECTED',
        message: err?.message || 'Zerodha execution error',
      };
    }
  }

  async getPositions(): Promise<Position[]> {
    if (!this.apiKey || !this.accessToken) return [];
    try {
      const res = await fetch(`${this.baseUrl}/portfolio/positions`, { headers: this.headers() });
      const json = await res.json();
      const net = json?.data?.net;
      if (!res.ok || !Array.isArray(net)) return [];
      return net
        .filter((p: any) => Number(p.quantity) !== 0)
        .map((p: any) => ({
          symbol: p.tradingsymbol,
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
