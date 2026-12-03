import { IBrokerAdapter, Candle, OrderRequest, OrderResult, Position } from './types';
import { fetchIndiaHistoricalCandles as fetchRealHistoricalCandles } from '../india/marketFeed';

const DHAN_SECURITY_MAP: Record<string, { securityId: string; segment: string; instrument: 'INDEX' | 'EQUITY' }> = {
  // Indices
  'NIFTY': { securityId: '13', segment: 'IDX_I', instrument: 'INDEX' },
  'BANKNIFTY': { securityId: '25', segment: 'IDX_I', instrument: 'INDEX' },
  'FINNIFTY': { securityId: '27', segment: 'IDX_I', instrument: 'INDEX' },
  'MIDCPNIFTY': { securityId: '44', segment: 'IDX_I', instrument: 'INDEX' },
  'SENSEX': { securityId: '51', segment: 'IDX_I', instrument: 'INDEX' },

  // Liquid NSE Equities
  'RELIANCE': { securityId: '2885', segment: 'NSE_EQ', instrument: 'EQUITY' },
  'TCS': { securityId: '11536', segment: 'NSE_EQ', instrument: 'EQUITY' },
  'INFY': { securityId: '1594', segment: 'NSE_EQ', instrument: 'EQUITY' },
  'HDFCBANK': { securityId: '1333', segment: 'NSE_EQ', instrument: 'EQUITY' },
  'ICICIBANK': { securityId: '4963', segment: 'NSE_EQ', instrument: 'EQUITY' },
  'SBIN': { securityId: '3045', segment: 'NSE_EQ', instrument: 'EQUITY' },
  'TATAMOTORS': { securityId: '3456', segment: 'NSE_EQ', instrument: 'EQUITY' },
  'BAJFINANCE': { securityId: '317', segment: 'NSE_EQ', instrument: 'EQUITY' },
  'ITC': { securityId: '1660', segment: 'NSE_EQ', instrument: 'EQUITY' },
  'LT': { securityId: '11483', segment: 'NSE_EQ', instrument: 'EQUITY' },
  'AXISBANK': { securityId: '5900', segment: 'NSE_EQ', instrument: 'EQUITY' },
  'KOTAKBANK': { securityId: '1922', segment: 'NSE_EQ', instrument: 'EQUITY' },
  'BHARTIARTL': { securityId: '10604', segment: 'NSE_EQ', instrument: 'EQUITY' },
  'IDEA': { securityId: '14366', segment: 'NSE_EQ', instrument: 'EQUITY' },
  'ZOMATO': { securityId: '5097', segment: 'NSE_EQ', instrument: 'EQUITY' },
  'TATASTEEL': { securityId: '3499', segment: 'NSE_EQ', instrument: 'EQUITY' },
};

export class DhanAdapter implements IBrokerAdapter {
  name: 'DHAN' = 'DHAN';
  private clientId: string;
  private accessToken: string;
  private baseUrl = 'https://api.dhan.co/v2';

  constructor(clientId?: string, accessToken?: string) {
    this.clientId = (clientId || process.env.DHAN_CLIENT_ID || '').trim();
    this.accessToken = (accessToken || process.env.DHAN_ACCESS_TOKEN || '').trim();
  }

  private getHeaders() {
    return {
      'Content-Type': 'application/json',
      'Accept': 'application/json',
      'access-token': this.accessToken,
      'client-id': this.clientId,
    };
  }

  async testConnection(): Promise<{
    success: boolean;
    message: string;
    balance?: number;
    currency?: string;
    balanceDisplay?: string;
    accountStatus?: 'CONNECTED' | 'DISCONNECTED';
  }> {
    if (!this.clientId || !this.accessToken) {
      return {
        success: false,
        message: 'Dhan Client ID and 24-hr Access Token are required.',
        accountStatus: 'DISCONNECTED',
      };
    }

    try {
      const fundRes = await fetch(`${this.baseUrl}/fundlimit`, {
        headers: this.getHeaders(),
        signal: AbortSignal.timeout(7000),
      });

      if (fundRes.ok) {
        const data = await fundRes.json();
        const rawBal = typeof data.availabelBalance === 'number'
          ? data.availabelBalance
          : (typeof data.availableBalance === 'number' ? data.availableBalance : (typeof data.sodLimit === 'number' ? data.sodLimit : 0));

        const balance = Number(rawBal.toFixed(2));
        const formatted = `₹${balance.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} INR`;

        return {
          success: true,
          message: `Connected to DhanHQ Live! Client: ${data.dhanClientId || this.clientId} • Available Margin: ${formatted}`,
          balance,
          currency: 'INR',
          balanceDisplay: formatted,
          accountStatus: 'CONNECTED',
        };
      }

      const res = await fetch(`${this.baseUrl}/profile`, {
        headers: this.getHeaders(),
        signal: AbortSignal.timeout(7000),
      });

      if (res.ok) {
        const data = await res.json();
        return {
          success: true,
          message: `Connected to DhanHQ Live! Client ID: ${data.dhanClientId || this.clientId}`,
          balance: 0,
          currency: 'INR',
          balanceDisplay: '₹0.00 INR (Connected)',
          accountStatus: 'CONNECTED',
        };
      }

      const errText = await res.text();
      let parsedErr = errText;
      try {
        const errObj = JSON.parse(errText);
        parsedErr = errObj.remarks || errObj.message || errText;
      } catch {}

      return {
        success: false,
        message: `DhanHQ Authentication Failed: ${parsedErr || res.statusText}. Verify Client ID & Access Token.`,
        accountStatus: 'DISCONNECTED',
      };
    } catch (err: any) {
      return {
        success: false,
        message: err.message || 'Failed connecting to DhanHQ API server.',
        accountStatus: 'DISCONNECTED',
      };
    }
  }

  async getLatestCandles(symbol: string = 'NIFTY', timeframe: string = '5m', count: number = 50): Promise<Candle[]> {
    const sym = symbol.toUpperCase().trim();
    const mapping = DHAN_SECURITY_MAP[sym];

    if (this.accessToken && mapping) {
      try {
        const interval =
          timeframe === '1m' ? '1' :
          timeframe === '5m' ? '5' :
          timeframe === '15m' ? '15' :
          timeframe === '1h' ? '60' : '5';

        const fromDate = new Date(Date.now() - 72 * 3600 * 1000).toISOString().split('T')[0];
        const toDate = new Date().toISOString().split('T')[0];

        const res = await fetch(`${this.baseUrl}/charts/intraday`, {
          method: 'POST',
          headers: this.getHeaders(),
          body: JSON.stringify({
            securityId: mapping.securityId,
            exchangeSegment: mapping.segment,
            instrument: mapping.instrument,
            interval,
            oi: false,
            fromDate,
            toDate,
          }),
          signal: AbortSignal.timeout(7000),
        });

        if (res.ok) {
          const data = await res.json();
          // Dhan v2 columnar response: { open: [], high: [], low: [], close: [], volume: [], timestamp: [] }
          if (Array.isArray(data?.timestamp) && Array.isArray(data?.close) && data.close.length > 0) {
            const candles: Candle[] = [];
            for (let i = 0; i < data.timestamp.length; i++) {
              candles.push({
                timestamp: Number(data.timestamp[i]) * 1000,
                open: Number(data.open[i]),
                high: Number(data.high[i]),
                low: Number(data.low[i]),
                close: Number(data.close[i]),
                volume: Number(data.volume?.[i] || 0),
              });
            }
            return candles.slice(-count);
          }
        }
      } catch (err: any) {
        console.warn('Dhan intraday candle fetch fallback:', err.message);
      }
    }

    // Real open fallback via Yahoo Finance (.NS for NSE equities, ^NSEI/^NSEBANK for indices)
    try {
      const yahooSym = sym === 'NIFTY' ? '^NSEI'
        : sym === 'BANKNIFTY' ? '^NSEBANK'
        : sym === 'FINNIFTY' ? '^CNXFIN'
        : sym === 'SENSEX' ? '^BSESN'
        : `${sym}.NS`;
      const { candles } = await fetchRealHistoricalCandles(yahooSym, timeframe, 5);
      if (candles.length > 0) return candles.slice(-count);
    } catch {}

    throw new Error(`Unable to fetch real NSE/Dhan market candles for ${symbol}.`);
  }

  async placeOrder(order: OrderRequest): Promise<OrderResult> {
    if (order.paperTrade) {
      let refPrice = order.price || 0;
      if (!refPrice) {
        try {
          const candles = await this.getLatestCandles(order.symbol, '5m', 2);
          refPrice = candles[candles.length - 1]?.close || 0;
        } catch {}
      }
      return {
        success: true,
        orderId: `PAPER-DHAN-${Date.now()}`,
        symbol: order.symbol,
        side: order.side,
        price: refPrice,
        quantity: order.quantity,
        status: 'FILLED',
        message: `Dhan Paper Trade Executed (${order.symbol} @ ₹${refPrice})`,
      };
    }

    if (!this.clientId || !this.accessToken) {
      return {
        success: false,
        symbol: order.symbol,
        side: order.side,
        price: 0,
        quantity: order.quantity,
        status: 'REJECTED',
        message: 'Dhan Client ID & Access Token required for live order execution.',
      };
    }

    try {
      const sym = order.symbol.toUpperCase().trim();
      const mapping = DHAN_SECURITY_MAP[sym];
      if (!mapping) {
        return {
          success: false,
          symbol: order.symbol,
          side: order.side,
          price: 0,
          quantity: order.quantity,
          status: 'REJECTED',
          message: `Unmapped Dhan symbol "${order.symbol}". Supported: ${Object.keys(DHAN_SECURITY_MAP).join(', ')}.`,
        };
      }
      if (mapping.segment === 'IDX_I') {
        return {
          success: false,
          symbol: order.symbol,
          side: order.side,
          price: 0,
          quantity: order.quantity,
          status: 'REJECTED',
          message: `Direct spot index (${sym}) cannot be traded directly; select a valid NSE_EQ stock or F&O contract ID.`,
        };
      }

      const correlationId = `MYALGO_${Date.now()}`;
      const payload = {
        dhanClientId: this.clientId,
        correlationId,
        transactionType: order.side,
        exchangeSegment: mapping.segment,
        productType: 'INTRADAY',
        orderType: order.orderType === 'LIMIT' ? 'LIMIT' : 'MARKET',
        validity: 'DAY',
        tradingSymbol: sym,
        securityId: mapping.securityId,
        quantity: Math.max(1, Math.round(order.quantity)),
        price: order.orderType === 'LIMIT' ? (order.price || 0) : 0,
      };

      const res = await fetch(`${this.baseUrl}/orders`, {
        method: 'POST',
        headers: this.getHeaders(),
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (res.ok && (data.orderId || data.orderStatus)) {
        return {
          success: true,
          orderId: data.orderId || correlationId,
          symbol: sym,
          side: order.side,
          price: order.price || 0,
          quantity: payload.quantity,
          status: 'FILLED',
          message: `Live Order Placed on DhanHQ! Status: ${data.orderStatus || 'SUBMITTED'}`,
        };
      }

      return {
        success: false,
        symbol: sym,
        side: order.side,
        price: 0,
        quantity: order.quantity,
        status: 'REJECTED',
        message: data.remarks || data.message || `Dhan order failed: HTTP ${res.status}`,
      };
    } catch (err: any) {
      return {
        success: false,
        symbol: order.symbol,
        side: order.side,
        price: 0,
        quantity: order.quantity,
        status: 'REJECTED',
        message: err.message,
      };
    }
  }

  async getPositions(): Promise<Position[]> {
    if (!this.accessToken) return [];
    try {
      const res = await fetch(`${this.baseUrl}/positions`, { headers: this.getHeaders() });
      if (!res.ok) return [];
      const data = await res.json();
      return (Array.isArray(data) ? data : [])
        .filter((p: any) => Number(p.netQty) !== 0)
        .map((p: any) => ({
          symbol: p.tradingSymbol,
          side: Number(p.netQty) > 0 ? 'BUY' : 'SELL',
          quantity: Math.abs(Number(p.netQty)),
          averagePrice: Number(p.buyAvg || p.sellAvg || 0),
          currentPrice: Number(p.lastTradedPrice || 0),
          unrealizedPnl: Number(p.unrealizedProfitLoss || 0),
        }));
    } catch {
      return [];
    }
  }
}
