import { IBrokerAdapter, Candle, OrderRequest, OrderResult, Position } from './types';
import { getAdminSupabase } from '../supabase';
import { fetchRealHistoricalCandles } from '../backtest/engine';

export class MetaTraderAdapter implements IBrokerAdapter {
  name: 'METATRADER' = 'METATRADER';
  private bridgeSecret: string;
  private metaApiToken?: string;
  private metaApiAccountId?: string;

  constructor(bridgeSecret?: string, metaApiToken?: string, metaApiAccountId?: string) {
    this.bridgeSecret = (bridgeSecret || process.env.MT_BRIDGE_SECRET || '').trim();
    this.metaApiToken = (metaApiToken || process.env.METAAPI_TOKEN || '').trim() || undefined;
    this.metaApiAccountId = (metaApiAccountId || process.env.METAAPI_ACCOUNT_ID || '').trim() || undefined;
  }

  async testConnection(): Promise<{
    success: boolean;
    message: string;
    balance?: number;
    currency?: string;
    balanceDisplay?: string;
    accountStatus?: 'CONNECTED' | 'DISCONNECTED';
  }> {
    // 1. MetaApi Cloud REST verification
    if (this.metaApiToken && this.metaApiAccountId) {
      try {
        const res = await fetch(
          `https://mt-client-api-v1.agiliumtrade.ai/users/current/accounts/${this.metaApiAccountId}/information`,
          {
            headers: { 'auth-token': this.metaApiToken },
            signal: AbortSignal.timeout(8000),
          }
        );
        if (res.ok) {
          const data = await res.json();
          const bal = Number(data.balance || 0);
          const cur = data.currency || 'USD';
          return {
            success: true,
            message: `Connected to MetaApi Cloud MT5! Server: ${data.server || 'Live'} • Balance: ${bal.toFixed(2)} ${cur}`,
            balance: bal,
            currency: cur,
            balanceDisplay: `${cur === 'INR' ? '₹' : '$'}${bal.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${cur}`,
            accountStatus: 'CONNECTED',
          };
        }
        const errText = await res.text().catch(() => '');
        return {
          success: false,
          message: `MetaApi Authentication Failed (HTTP ${res.status}): ${errText || 'Invalid token or account ID.'}`,
          accountStatus: 'DISCONNECTED',
        };
      } catch (err: any) {
        return {
          success: false,
          message: `MetaApi connection failed: ${err.message}`,
          accountStatus: 'DISCONNECTED',
        };
      }
    }

    // 2. Local Windows MT5 Bridge Heartbeat verification (requires bridgeSecret)
    if (!this.bridgeSecret) {
      return {
        success: false,
        message: 'Enter MetaApi Cloud Token + Account ID OR a valid MT5 Bridge Secret Key.',
        accountStatus: 'DISCONNECTED',
      };
    }

    try {
      const supabase = getAdminSupabase();
      const { data } = await supabase
        .from('system_logs')
        .select('*')
        .eq('source', 'MT5_LOCAL_BRIDGE')
        .order('timestamp', { ascending: false })
        .limit(5);

      if (data && data.length > 0) {
        const matching = data.find((row: any) => !row.metadata?.bridgeSecret || row.metadata.bridgeSecret === this.bridgeSecret);
        if (matching) {
          const lastSeen = new Date(matching.timestamp).getTime();
          const diffMinutes = (Date.now() - lastSeen) / (1000 * 60);
          if (diffMinutes < 10) {
            const bal = Number(matching.metadata?.balance || 0);
            const cur = matching.metadata?.currency || 'USD';
            return {
              success: true,
              message: `MT5 Local Bridge Online! (Heartbeat ${Math.max(1, Math.round(diffMinutes))}m ago)`,
              balance: bal,
              currency: cur,
              balanceDisplay: `$${bal.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${cur}`,
              accountStatus: 'CONNECTED',
            };
          }
        }
      }

      return {
        success: false,
        message: 'No active MT5 Local Bridge heartbeat detected in last 10 mins. Start mt5_bridge/mt5_runner.py on Windows or connect MetaApi Cloud credentials.',
        accountStatus: 'DISCONNECTED',
      };
    } catch (err: any) {
      return {
        success: false,
        message: `MT5 verification error: ${err.message}`,
        accountStatus: 'DISCONNECTED',
      };
    }
  }

  async getLatestCandles(symbol: string = 'EURUSD', timeframe: string = '5m', count: number = 50): Promise<Candle[]> {
    const minutes =
      timeframe === '1m' ? 1 :
      timeframe === '3m' ? 3 :
      timeframe === '5m' ? 5 :
      timeframe === '10m' ? 10 :
      timeframe === '15m' ? 15 : 60;
    const days = Math.max(2, Math.ceil((count * minutes) / 1440) + 1);

    const { candles } = await fetchRealHistoricalCandles(symbol, timeframe, days);
    if (candles.length > 0) return candles.slice(-count);
    throw new Error(`Unable to fetch real MT5/Forex market candles for ${symbol}.`);
  }

  async placeOrder(order: OrderRequest): Promise<OrderResult> {
    const orderId = `MT5-${Date.now()}`;
    let price = order.price || 0;
    if (!price) {
      try {
        const candles = await this.getLatestCandles(order.symbol, '1m', 2);
        price = candles[candles.length - 1]?.close || 0;
      } catch {}
    }

    if (order.paperTrade) {
      return {
        success: true,
        orderId: `PAPER-${orderId}`,
        symbol: order.symbol,
        side: order.side,
        price,
        quantity: order.quantity,
        status: 'FILLED',
        message: `MT5 Paper Trade Executed (${order.symbol} @ ${price})`,
      };
    }

    // 1. MetaApi Cloud Execution
    if (this.metaApiToken && this.metaApiAccountId) {
      try {
        const action = order.side === 'BUY' ? 'ORDER_TYPE_BUY' : 'ORDER_TYPE_SELL';
        const res = await fetch(
          `https://mt-client-api-v1.agiliumtrade.ai/users/current/accounts/${this.metaApiAccountId}/trade`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'auth-token': this.metaApiToken,
            },
            body: JSON.stringify({
              actionType: action,
              symbol: order.symbol,
              volume: order.quantity,
              stopLoss: order.stopLoss,
              takeProfit: order.takeProfit,
              comment: 'MyAlgo Cloud Execution',
            }),
            signal: AbortSignal.timeout(10000),
          }
        );

        const data = await res.json();
        if (res.ok && data.orderId) {
          return {
            success: true,
            orderId: String(data.orderId),
            symbol: order.symbol,
            side: order.side,
            price: Number(data.price) || price,
            quantity: order.quantity,
            status: 'FILLED',
            message: `MetaApi Cloud MT5 Order Placed! Ticket: ${data.orderId}`,
          };
        }

        return {
          success: false,
          symbol: order.symbol,
          side: order.side,
          price: 0,
          quantity: order.quantity,
          status: 'REJECTED',
          message: data.message || `MetaApi order rejected (HTTP ${res.status})`,
        };
      } catch (err: any) {
        return {
          success: false,
          symbol: order.symbol,
          side: order.side,
          price: 0,
          quantity: order.quantity,
          status: 'REJECTED',
          message: `MetaApi live trade error: ${err.message}`,
        };
      }
    }

    // 2. Local Windows Bridge Queue (requires bridgeSecret and active heartbeat)
    if (!this.bridgeSecret) {
      return {
        success: false,
        symbol: order.symbol,
        side: order.side,
        price: 0,
        quantity: order.quantity,
        status: 'REJECTED',
        message: 'MT5 credentials missing: provide MetaApi Cloud Token/Account or Bridge Secret.',
      };
    }

    try {
      const supabase = getAdminSupabase();
      const { error } = await supabase.from('system_logs').insert({
        level: 'TRADE_SIGNAL',
        source: 'METATRADER_BRIDGE',
        message: `MT5 Live Order Dispatched: ${order.side} ${order.quantity} ${order.symbol} @ ${price}`,
        metadata: {
          orderId,
          symbol: order.symbol,
          side: order.side,
          quantity: order.quantity,
          price,
          stopLoss: order.stopLoss,
          takeProfit: order.takeProfit,
          paperTrade: false,
          status: 'PENDING_BRIDGE_EXECUTION',
        },
      });

      if (error) {
        return {
          success: false,
          symbol: order.symbol,
          side: order.side,
          price: 0,
          quantity: order.quantity,
          status: 'REJECTED',
          message: `Failed queuing MT5 bridge order: ${error.message}`,
        };
      }

      return {
        success: true,
        orderId,
        symbol: order.symbol,
        side: order.side,
        price,
        quantity: order.quantity,
        status: 'PENDING',
        message: 'Order signal queued for Windows MT5 Bridge execution.',
      };
    } catch (e: any) {
      return {
        success: false,
        symbol: order.symbol,
        side: order.side,
        price: 0,
        quantity: order.quantity,
        status: 'REJECTED',
        message: `MT5 Bridge Queue error: ${e.message}`,
      };
    }
  }

  async getPositions(): Promise<Position[]> {
    if (this.metaApiToken && this.metaApiAccountId) {
      try {
        const res = await fetch(
          `https://mt-client-api-v1.agiliumtrade.ai/users/current/accounts/${this.metaApiAccountId}/positions`,
          { headers: { 'auth-token': this.metaApiToken }, signal: AbortSignal.timeout(7000) }
        );
        if (res.ok) {
          const data = await res.json();
          return (Array.isArray(data) ? data : []).map((p: any) => ({
            symbol: p.symbol,
            side: String(p.type).includes('BUY') ? 'BUY' : 'SELL',
            quantity: Number(p.volume || 0),
            averagePrice: Number(p.openPrice || 0),
            currentPrice: Number(p.currentPrice || 0),
            unrealizedPnl: Number(p.profit || 0),
          }));
        }
      } catch {}
    }
    return [];
  }
}
