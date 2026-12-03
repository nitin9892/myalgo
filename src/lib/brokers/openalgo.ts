import { IBrokerAdapter, Candle, OrderRequest, OrderResult, Position } from './types';
import { fetchIndiaHistoricalCandles as fetchRealHistoricalCandles } from '../india/marketFeed';

/**
 * OpenAlgo Python-Bridge Compatible Adapter (https://docs.openalgo.in)
 * Mirrors openalgo client API (/api/v1/funds, /api/v1/history, /api/v1/placeorder, /api/v1/positionbook).
 */
export class OpenAlgoAdapter implements IBrokerAdapter {
  name = 'OPENALGO' as const;
  private apiKey: string;
  private host: string;

  constructor(apiKey?: string, host?: string) {
    this.apiKey = apiKey || process.env.OPENALGO_API_KEY || '';
    this.host = (host || process.env.OPENALGO_HOST || 'http://127.0.0.1:5000').replace(/\/$/, '');
  }

  async testConnection() {
    if (!this.apiKey) {
      return {
        success: false,
        message: 'OPENALGO_API_KEY is missing. Set key & host (default http://127.0.0.1:5000).',
        accountStatus: 'DISCONNECTED' as const,
      };
    }

    try {
      const res = await fetch(`${this.host}/api/v1/funds`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ apikey: this.apiKey }),
      });
      const json = await res.json();
      if (!res.ok || json.status !== 'success') {
        return {
          success: false,
          message: json?.message || `OpenAlgo HTTP ${res.status}`,
          accountStatus: 'DISCONNECTED' as const,
        };
      }
      const cash = Number(json?.data?.availablecash || 0);
      return {
        success: true,
        message: `Connected to OpenAlgo Host (${this.host})`,
        balance: cash,
        currency: 'INR',
        balanceDisplay: `₹${cash.toLocaleString('en-IN')}`,
        accountStatus: 'CONNECTED' as const,
      };
    } catch (err: any) {
      return {
        success: false,
        message: `Cannot reach OpenAlgo host (${this.host}): ${err?.message || 'Host offline'}`,
        accountStatus: 'DISCONNECTED' as const,
      };
    }
  }

  async getLatestCandles(symbol: string, timeframe: string = '5m', count: number = 150): Promise<Candle[]> {
    if (this.apiKey) {
      try {
        const end = new Date();
        const start = new Date(end.getTime() - 6 * 86400_000);
        const res = await fetch(`${this.host}/api/v1/history`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            apikey: this.apiKey,
            symbol: symbol.toUpperCase().replace('.NS', ''),
            exchange: 'NSE',
            interval: timeframe,
            start_date: start.toISOString().slice(0, 10),
            end_date: end.toISOString().slice(0, 10),
          }),
        });
        const json = await res.json();
        if (res.ok && Array.isArray(json?.data) && json.data.length > 0) {
          const parsed: Candle[] = json.data
            .map((r: any) => ({
              timestamp: typeof r.timestamp === 'number' ? r.timestamp * 1000 : new Date(r.timestamp || r.datetime).getTime(),
              open: Number(r.open),
              high: Number(r.high),
              low: Number(r.low),
              close: Number(r.close),
              volume: Number(r.volume || 0),
            }))
            .sort((a: Candle, b: Candle) => a.timestamp - b.timestamp);
          return parsed.slice(-count);
        }
      } catch {
        // Fallback smoothly to Yahoo NSE historical candles
      }
    }

    const { candles } = await fetchRealHistoricalCandles(symbol, timeframe, 5);
    return candles.slice(-count);
  }

  async placeOrder(order: OrderRequest): Promise<OrderResult> {
    if (order.paperTrade) {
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
          message: 'No live reference quote available for OpenAlgo paper simulation.',
        };
      }
      return {
        success: true,
        orderId: `OA-PAPER-${Date.now()}`,
        symbol: order.symbol,
        side: order.side,
        price: refPrice,
        quantity: order.quantity,
        status: 'FILLED',
        message: 'Simulated via OpenAlgo MIS Paper Guard (NO live broker order sent)',
      };
    }

    if (!this.apiKey) {
      return {
        success: false,
        symbol: order.symbol,
        side: order.side,
        price: 0,
        quantity: order.quantity,
        status: 'REJECTED',
        message: 'OPENALGO_API_KEY not configured for live execution.',
      };
    }

    try {
      const res = await fetch(`${this.host}/api/v1/placeorder`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          apikey: this.apiKey,
          strategy: 'AI_Quant_India',
          symbol: order.symbol.toUpperCase().replace('.NS', ''),
          action: order.side,
          exchange: 'NSE',
          pricetype: order.orderType,
          product: 'MIS',
          quantity: String(order.quantity),
          price: order.orderType === 'LIMIT' ? String(order.price || 0) : '0',
        }),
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
          message: json?.message || 'OpenAlgo placeorder rejected',
        };
      }
      return {
        success: true,
        orderId: json?.orderid || `OA-LIVE-${Date.now()}`,
        symbol: order.symbol,
        side: order.side,
        price: order.price || 0,
        quantity: order.quantity,
        status: 'FILLED',
        message: 'Order routed to OpenAlgo MIS Engine',
      };
    } catch (err: any) {
      return {
        success: false,
        symbol: order.symbol,
        side: order.side,
        price: 0,
        quantity: order.quantity,
        status: 'REJECTED',
        message: err?.message || 'OpenAlgo host unreachable',
      };
    }
  }

  async getPositions(): Promise<Position[]> {
    if (!this.apiKey) return [];
    try {
      const res = await fetch(`${this.host}/api/v1/positionbook`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ apikey: this.apiKey }),
      });
      const json = await res.json();
      if (!res.ok || !Array.isArray(json?.data)) return [];
      return json.data
        .filter((p: any) => Number(p.quantity) !== 0)
        .map((p: any) => ({
          symbol: p.symbol,
          side: Number(p.quantity) > 0 ? ('BUY' as const) : ('SELL' as const),
          quantity: Math.abs(Number(p.quantity)),
          averagePrice: Number(p.average_price || 0),
          currentPrice: Number(p.ltp || p.average_price || 0),
          unrealizedPnl: Number(p.pnl || 0),
        }));
    } catch {
      return [];
    }
  }
}
