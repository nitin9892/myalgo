import { IBrokerAdapter, BrokerType } from './types';
import { DhanAdapter } from './dhan';
import { DeltaAdapter } from './delta';
import { MetaTraderAdapter } from './metatrader';
import { UpstoxAdapter } from './upstox';
import { OpenAlgoAdapter } from './openalgo';
import { ZerodhaAdapter } from './zerodha';
import { AngelOneAdapter } from './angelone';

export function getBrokerAdapter(type: BrokerType, credentials?: any): IBrokerAdapter {
  switch (type) {
    case 'DHAN':
      return new DhanAdapter(credentials?.clientId, credentials?.accessToken);
    case 'DELTA':
      const isIndia = credentials?.region !== 'GLOBAL';
      return new DeltaAdapter(credentials?.apiKey, credentials?.apiSecret, isIndia, credentials?.detectedBaseUrl);
    case 'METATRADER':
      return new MetaTraderAdapter(credentials?.bridgeSecret, credentials?.metaApiToken, credentials?.metaApiAccountId);
    case 'UPSTOX':
      return new UpstoxAdapter(credentials?.accessToken, credentials?.baseUrl, Boolean(credentials?.liveTradingEnabled));
    case 'OPENALGO':
      return new OpenAlgoAdapter(credentials?.apiKey, credentials?.host);
    case 'ZERODHA':
      return new ZerodhaAdapter(credentials?.apiKey, credentials?.accessToken);
    case 'ANGELONE':
      return new AngelOneAdapter(credentials?.apiKey, credentials?.jwtToken);
    default:
      throw new Error(`Unsupported broker type: ${type}`);
  }
}
