import { IBrokerAdapter, Candle, OrderRequest, OrderResult, Position } from './types';
import { fetchIndiaHistoricalCandles as fetchRealHistoricalCandles } from '../india/marketFeed';

/**
 * Angel One SmartAPI Adapter
 * Enforces paper-first default unless order.paperTrade === false AND LIVE_TRADING_ENABLED === 'true'.
 */
export class AngelOneAdapter implements IBrokerAdapter {
  name = 'ANGELONE' as const;
  private apiKey: string;
  private jwtToken: string;
  private baseUrl = 'https://apiconnect.angelone.in';

  constructor(apiKey?: string, jwtToken?: string) {
    this.apiKey = apiKey || process.env.ANGELONE_API_KEY || '';
    this.jwtToken = jwtToken || process.env.ANGELONE_JWT_TOKEN || '';
  }

  private headers() {
    return {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'X-UserType': 'USER',
      'X-SourceID': 'WEB',
      'X-ClientLocalIP': '127.0.0.1',
      'X-ClientPublicIP': '127.0.0.1',
      'X-MACAddress': '00:00:00:00:00:00',
      'X-PrivateKey': this.apiKey,
      Authorization: `Bearer ${this.jwtToken}`,
    };
  }

  async testConnection() {
    if (!this.apiKey || !this.jwtToken) {
      return {
        success: false,
        message: 'Angel One SmartAPI Key or JWT Bearer Token missing.',
        accountStatus: 'DISCONNECTED' as const,
      };
    }

    try {
      const res = await fetch(`${this.baseUrl}/rest/secure/angelbroking/user/v1/getRMS`, {
        headers: this.headers(),
        signal: AbortSignal.timeout(7000),
      });
      const json = await res.json();
      if (!res.ok || !json?.status) {
        return {
          success: false,
          message: json?.message || `Angel One Error HTTP ${res.status}`,
          accountStatus: 'DISCONNECTED' as const,
        };
      }
      const cash = Number(json?.data?.availablecash || json?.data?.net || 0);
      return {
        success: true,
        message: 'Connected to Angel One SmartAPI',
        balance: cash,
        currency: 'INR',
        balanceDisplay: `₹${cash.toLocaleString('en-IN')}`,
        accountStatus: 'CONNECTED' as const,
      };
    } catch (err: any) {
      return {
        success: false,
        message: `Angel One connection failed: ${err?.message || 'Network error'}`,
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
          message: 'No live reference quote available for Angel One paper simulation.',
        };
      }
      return {
        success: true,
        orderId: `ANGEL-PAPER-${Date.now()}`,
        symbol: order.symbol,
        side: order.side,
        price: refPrice,
        quantity: order.quantity,
        status: 'FILLED',
        message: 'Angel One SmartAPI Paper Fill (live order routing locked by policy)',
      };
    }

    return {
      success: false,
      symbol: order.symbol,
      side: order.side,
      price: 0,
      quantity: order.quantity,
      status: 'REJECTED',
      message: 'Live Angel One SmartAPI order placement requires explicit symboltoken mapping.',
    };
  }

  async getPositions(): Promise<Position[]> {
    if (!this.apiKey || !this.jwtToken) return [];
    try {
      const res = await fetch(`${this.baseUrl}/rest/secure/angelbroking/order/v1/getPosition`, {
        headers: this.headers(),
      });
      const json = await res.json();
      if (!res.ok || !Array.isArray(json?.data)) return [];
      return json.data
        .filter((p: any) => Number(p.netqty) !== 0)
        .map((p: any) => ({
          symbol: p.tradingsymbol,
          side: Number(p.netqty) > 0 ? ('BUY' as const) : ('SELL' as const),
          quantity: Math.abs(Number(p.netqty)),
          averagePrice: Number(p.totalbuyavgprice || p.avgnetprice || 0),
          currentPrice: Number(p.ltp || 0),
          unrealizedPnl: Number(p.unrealised || 0),
        }));
    } catch {
      return [];
    }
  }
}
