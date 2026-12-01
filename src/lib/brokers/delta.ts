import CryptoJS from 'crypto-js';
import { IBrokerAdapter, Candle, OrderRequest, OrderResult, Position } from './types';
import { fetchRealHistoricalCandles } from '../backtest/engine';

export class DeltaAdapter implements IBrokerAdapter {
  name: 'DELTA' = 'DELTA';
  private apiKey: string;
  private apiSecret: string;
  private isIndia: boolean;
  private baseUrl: string;

  constructor(apiKey?: string, apiSecret?: string, isIndia: boolean = true, overrideBaseUrl?: string) {
    this.apiKey = (apiKey || process.env.DELTA_API_KEY || '').trim().replace(/^['"]|['"]$/g, '');
    this.apiSecret = (apiSecret || process.env.DELTA_API_SECRET || '').trim().replace(/^['"]|['"]$/g, '');
    this.isIndia = isIndia;
    this.baseUrl = overrideBaseUrl || (isIndia ? 'https://api.india.delta.exchange' : 'https://api.delta.exchange');
  }

  private generateSignature(method: string, path: string, queryStr: string, payload: string, timestamp: string): string {
    const message = method.toUpperCase() + timestamp + path + queryStr + payload;
    return CryptoJS.HmacSHA256(message, this.apiSecret).toString(CryptoJS.enc.Hex);
  }

  private getAuthHeaders(method: string, path: string, queryStr: string = '', payload: string = '') {
    const timestamp = Math.floor(Date.now() / 1000).toString();
    const signature = this.generateSignature(method, path, queryStr, payload, timestamp);
    const headers: Record<string, string> = {
      'Accept': 'application/json',
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) MyAlgo/1.0',
      'api-key': this.apiKey,
      'signature': signature,
      'timestamp': timestamp,
    };
    if (payload && method.toUpperCase() !== 'GET') {
      headers['Content-Type'] = 'application/json';
    }
    return headers;
  }

  async testConnection(): Promise<{
    success: boolean;
    message: string;
    balance?: number;
    currency?: string;
    balanceDisplay?: string;
    accountStatus?: 'CONNECTED' | 'DISCONNECTED';
    detectedBaseUrl?: string;
  }> {
    if (!this.apiKey || !this.apiSecret) {
      return { success: false, message: 'Please enter both Delta API Key and API Secret', accountStatus: 'DISCONNECTED' };
    }

    const priorityUrls = this.isIndia
      ? ['https://api.india.delta.exchange', 'https://api.delta.exchange', 'https://cdn-ind.testnet.deltaex.org', 'https://testnet-api.delta.exchange']
      : ['https://api.delta.exchange', 'https://api.india.delta.exchange', 'https://testnet-api.delta.exchange', 'https://cdn-ind.testnet.deltaex.org'];

    const endpoints = ['/v2/wallet/balances', '/v2/positions/margined'];
    let lastErrorCode = '';
    let lastErrorDetail = '';
    let detectedIp = '';
    let matchedRegion = '';

    for (const url of priorityUrls) {
      for (const path of endpoints) {
        try {
          const headers = this.getAuthHeaders('GET', path);
          const res = await fetch(`${url}${path}`, { method: 'GET', headers, signal: AbortSignal.timeout(7000) });

          if (res.ok) {
            let regionName = 'Delta Exchange';
            if (url.includes('cdn-ind.testnet')) regionName = 'Delta India (Testnet Demo)';
            else if (url.includes('testnet-api')) regionName = 'Delta Global (Testnet Demo)';
            else if (url.includes('india')) regionName = 'Delta India (Live)';
            else regionName = 'Delta Global (Live)';

            this.baseUrl = url;

            let balanceDisplay = '₹0.00 INR';
            let mainBalance = 0;
            const mainCurrency = 'INR';

            try {
              const data = await res.json();
              const balances = data.result || [];
              const inrItem = balances.find((b: any) => b.asset_symbol?.toUpperCase() === 'INR');
              const refUsdItem = balances.find((b: any) =>
                b.asset_symbol?.toUpperCase().includes('REF') ||
                b.asset_symbol?.toUpperCase() === 'USD'
              );
              const usdtItem = balances.find((b: any) => b.asset_symbol?.toUpperCase() === 'USDT');

              const inrVal = inrItem ? parseFloat(inrItem.available_balance || inrItem.balance || '0') : 0;
              const refUsdVal = refUsdItem ? parseFloat(refUsdItem.available_balance || refUsdItem.balance || '0') : 0;
              const usdtVal = usdtItem ? parseFloat(usdtItem.available_balance || usdtItem.balance || '0') : 0;

              if (inrVal > 0) {
                mainBalance = inrVal;
                balanceDisplay = `₹${inrVal.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} INR`;
              } else if (refUsdVal > 0) {
                const inrEquivalent = refUsdVal * 85;
                mainBalance = inrEquivalent;
                balanceDisplay = `₹${inrEquivalent.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} INR`;
              } else if (usdtVal > 0) {
                const inrEquivalent = usdtVal * 85;
                mainBalance = inrEquivalent;
                balanceDisplay = `₹${inrEquivalent.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} INR`;
              } else {
                const nonZero = balances.filter((b: any) => parseFloat(b.balance || '0') > 0);
                if (nonZero.length > 0) {
                  const first = nonZero[0];
                  const rawVal = parseFloat(first.available_balance || first.balance || '0');
                  const isUsdLike = first.asset_symbol?.toUpperCase().includes('USD');
                  const inrEquivalent = isUsdLike ? rawVal * 85 : rawVal;
                  mainBalance = inrEquivalent;
                  balanceDisplay = `₹${inrEquivalent.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} INR`;
                }
              }
            } catch (err) {
              console.error('Failed to parse Delta balances:', err);
            }

            return {
              success: true,
              message: `Connected successfully to ${regionName}! Live account verified.`,
              balance: mainBalance,
              currency: mainCurrency,
              balanceDisplay,
              accountStatus: 'CONNECTED',
              detectedBaseUrl: url,
            };
          }

          try {
            const data = await res.json();
            const code = data.error?.code || data.code || '';
            const msg = data.error?.message || data.message || '';
            const clientIp = data.error?.context?.client_ip || '';

            if (clientIp) detectedIp = clientIp;

            if (code.includes('ip') || code.includes('whitelist')) {
              lastErrorCode = code;
              lastErrorDetail = msg || code;
              matchedRegion = url.includes('india') ? 'Delta India' : 'Delta Global';
              break;
            }

            lastErrorCode = code || lastErrorCode;
            lastErrorDetail = msg || code || lastErrorDetail;
          } catch {
            lastErrorDetail = `HTTP ${res.status}`;
          }
        } catch (err: any) {
          lastErrorDetail = err.message || 'Network connection failed';
        }
      }

      if (lastErrorCode.includes('ip') || lastErrorCode.includes('whitelist')) {
        break;
      }
    }

    if (!detectedIp) {
      try {
        const ipRes = await fetch('https://api.ipify.org?format=json', { cache: 'no-store', signal: AbortSignal.timeout(2500) });
        if (ipRes.ok) {
          const ipData = await ipRes.json();
          if (ipData.ip) detectedIp = ipData.ip;
        }
      } catch {}
    }

    let diagnosticAdvice = `Delta Error (${lastErrorCode || lastErrorDetail})`;
    const isIpWhitelistError =
      lastErrorCode.includes('ip') ||
      lastErrorCode.includes('whitelist') ||
      lastErrorDetail.includes('ip') ||
      lastErrorDetail.includes('whitelist');

    if (isIpWhitelistError) {
      diagnosticAdvice = `🚨 IP Whitelist Required on ${matchedRegion || 'Delta Exchange'}! Detected IP: [ ${detectedIp || 'Unknown'} ]. Paste this IP in Delta API Key Whitelist Settings.`;
    } else if (lastErrorCode === 'invalid_api_key') {
      diagnosticAdvice = `Invalid API Key (invalid_api_key). Verify your Delta region (India vs Global) and ensure Live keys are used.`;
    } else if (lastErrorCode === 'signature_mismatch' || lastErrorCode === 'invalid_signature') {
      diagnosticAdvice = `Signature Mismatch on ${matchedRegion || 'Delta'}. Re-verify your API Secret.`;
    } else if (lastErrorCode.includes('permission') || lastErrorCode.includes('scope')) {
      diagnosticAdvice = `Missing Permissions: Enable both "Read" and "Trade" scopes on your Delta API key.`;
    }

    return {
      success: false,
      message: diagnosticAdvice,
      accountStatus: 'DISCONNECTED',
    };
  }

  async getLatestCandles(symbol: string = 'BTCUSD', timeframe: string = '5m', count: number = 50): Promise<Candle[]> {
    const minutes =
      timeframe === '1m' ? 1 :
      timeframe === '3m' ? 3 :
      timeframe === '5m' ? 5 :
      timeframe === '10m' ? 10 :
      timeframe === '15m' ? 15 :
      timeframe === '1h' ? 60 :
      timeframe === '1d' ? 1440 : 5;
    const days = Math.max(1, Math.ceil((count * minutes) / 1440) + 1);

    try {
      const { candles } = await fetchRealHistoricalCandles(symbol, timeframe, days);
      if (candles.length > 0) {
        return candles.slice(-count);
      }
    } catch {}

    throw new Error(`Unable to fetch real Delta candles for ${symbol} (${timeframe}).`);
  }

  async placeOrder(order: OrderRequest): Promise<OrderResult> {
    let sym = order.symbol.toUpperCase().trim();
    if (sym === 'BTC' || sym === 'BTCUSDT') sym = 'BTCUSD';
    else if (sym === 'ETH' || sym === 'ETHUSDT') sym = 'ETHUSD';
    else if (sym === 'SOL' || sym === 'SOLUSDT' || sym === 'SPL' || sym === 'SPLUSD') sym = 'SOLUSD';
    else if (sym === 'XRP' || sym === 'XRPUSDT') sym = 'XRPUSD';

    // Handle paper trades cleanly without calling live exchange
    if (order.paperTrade) {
      let refPrice = order.price || 0;
      if (!refPrice) {
        try {
          const candles = await this.getLatestCandles(sym, '1m', 2);
          refPrice = candles[candles.length - 1]?.close || 0;
        } catch {}
      }
      return {
        success: true,
        orderId: `PAPER-DELTA-${Date.now()}`,
        symbol: sym,
        side: order.side,
        price: refPrice,
        quantity: order.quantity,
        status: 'FILLED',
        message: `Paper Trade Simulated on Delta (${sym} @ ${refPrice})`,
      };
    }

    if (!this.apiKey || !this.apiSecret) {
      return {
        success: false,
        symbol: sym,
        side: order.side,
        price: order.price || 0,
        quantity: order.quantity,
        status: 'REJECTED',
        message: 'Delta API Key & Secret required for live order execution. Connect your broker first.',
      };
    }

    try {
      const path = '/v2/orders';
      const knownProductIds: Record<string, number> = {
        'BTCUSD': 27,
        'ETHUSD': 3136,
        'SOLUSD': 14823,
        'XRPUSD': 14969,
      };

      let productId: number | undefined = knownProductIds[sym];
      if (!productId) {
        try {
          const prodRes = await fetch(`${this.baseUrl}/v2/products`, { signal: AbortSignal.timeout(5000) });
          if (prodRes.ok) {
            const prodData = await prodRes.json();
            const list = Array.isArray(prodData.result) ? prodData.result : [];
            const match = list.find((p: any) => p.symbol === sym && p.contract_type === 'perpetual_futures') ||
                          list.find((p: any) => p.symbol === sym);
            if (match?.id) productId = Number(match.id);
          }
        } catch {}
      }

      if (order.leverage && productId) {
        try {
          const levPath = '/v2/orders/leverage';
          const levPayload = JSON.stringify({ product_id: productId, leverage: String(order.leverage) });
          const levHeaders = this.getAuthHeaders('POST', levPath, '', levPayload);
          const levRes = await fetch(`${this.baseUrl}${levPath}`, {
            method: 'POST',
            headers: levHeaders,
            body: levPayload,
          });
          if (!levRes.ok) {
            console.warn(`Delta leverage update returned HTTP ${levRes.status} for product ${productId}`);
          }
        } catch (levErr: any) {
          console.warn('Delta leverage warning:', levErr.message);
        }
      }

      const contractSize = Math.max(1, Math.round(order.quantity));
      const payloadObj: any = {
        product_symbol: sym,
        size: contractSize,
        side: order.side.toLowerCase(),
        order_type: order.orderType === 'LIMIT' ? 'limit_order' : 'market_order',
      };
      if (productId) payloadObj.product_id = productId;
      if (order.orderType === 'LIMIT' && order.price) {
        payloadObj.limit_price = order.price.toString();
      }
      if (order.stopLoss) {
        payloadObj.bracket_stop_loss_price = order.stopLoss.toString();
      }
      if (order.takeProfit) {
        payloadObj.bracket_take_profit_price = order.takeProfit.toString();
      }

      const payload = JSON.stringify(payloadObj);
      const headers = this.getAuthHeaders('POST', path, '', payload);

      const res = await fetch(`${this.baseUrl}${path}`, {
        method: 'POST',
        headers,
        body: payload,
      });

      const data = await res.json();
      if (res.ok && data.success) {
        const fillPrice = Number(data.result?.average_fill_price || data.result?.limit_price || data.result?.price || order.price || 0);
        return {
          success: true,
          orderId: data.result?.id?.toString() || `${Date.now()}`,
          symbol: sym,
          side: order.side,
          price: fillPrice,
          quantity: contractSize,
          status: 'FILLED',
          message: `Live Order Executed on Delta Exchange! Order ID: ${data.result?.id}`,
        };
      }

      return {
        success: false,
        symbol: sym,
        side: order.side,
        price: 0,
        quantity: contractSize,
        status: 'REJECTED',
        message: data.error?.message || data.error?.code || 'Delta order rejected',
      };
    } catch (err: any) {
      return {
        success: false,
        symbol: sym,
        side: order.side,
        price: 0,
        quantity: order.quantity,
        status: 'REJECTED',
        message: err.message,
      };
    }
  }

  async getPositions(): Promise<Position[]> {
    if (!this.apiKey || !this.apiSecret) return [];
    try {
      const path = '/v2/positions/margined';
      const headers = this.getAuthHeaders('GET', path);
      const res = await fetch(`${this.baseUrl}${path}`, { headers });
      if (!res.ok) return [];
      const data = await res.json();
      if (!Array.isArray(data.result)) return [];
      return data.result
        .filter((p: any) => Number(p.size) !== 0)
        .map((p: any) => ({
          symbol: p.product_symbol,
          side: Number(p.size) > 0 ? 'BUY' : 'SELL',
          quantity: Math.abs(Number(p.size)),
          averagePrice: Number(p.entry_price) || 0,
          currentPrice: Number(p.mark_price) || 0,
          unrealizedPnl: Number(p.unrealized_pnl) || 0,
        }));
    } catch {
      return [];
    }
  }
}
