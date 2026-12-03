import { getAdminAuthFromRequest } from './admin';
import { AccessToken, verifyAccessTokenStatusOnly } from './tokenStorage';
import { cleanUserId } from '../brokers/store';

export interface RequestAuthResult {
  authorized: boolean;
  isAdmin: boolean;
  rawToken: string;
  userId: string;
  token?: AccessToken;
  error?: string;
}

/**
 * Extracts and verifies the active user's access code (or admin session) from HTTP request.
 * Checks x-access-token header, myalgo_access_token cookie, or admin auth headers.
 */
export async function requireAuthorizedUser(
  request: Request,
  body?: any
): Promise<RequestAuthResult> {
  // 1. Check Admin session first
  const adminAuth = getAdminAuthFromRequest(request);

  // 2. Extract trader access token from header, cookie, or body
  let rawCode = '';
  const headerToken = request.headers.get('x-access-token');
  if (headerToken && headerToken.trim()) {
    rawCode = headerToken.trim();
  } else {
    const cookieHeader = request.headers.get('cookie') || '';
    const match = cookieHeader.match(/myalgo_access_token=([^;]+)/);
    if (match && match[1]) {
      try {
        rawCode = decodeURIComponent(match[1]).trim();
      } catch {}
    }
  }

  if (!rawCode && body && typeof body.token === 'string' && body.token.trim()) {
    rawCode = body.token.trim();
  }

  if (!rawCode && adminAuth.authorized) {
    return {
      authorized: true,
      isAdmin: true,
      rawToken: 'ADMIN',
      userId: 'ADMIN',
    };
  }

  if (!rawCode || rawCode.toUpperCase() === 'DEFAULT_TRADER') {
    return {
      authorized: false,
      isAdmin: adminAuth.authorized,
      rawToken: '',
      userId: '',
      error: 'Unauthorized: Valid access code required',
    };
  }

  const verification = await verifyAccessTokenStatusOnly(rawCode);
  if (!verification.valid || !verification.token) {
    return {
      authorized: false,
      isAdmin: adminAuth.authorized,
      rawToken: rawCode,
      userId: cleanUserId(rawCode),
      error: verification.message || 'Invalid or revoked access code',
    };
  }

  return {
    authorized: true,
    isAdmin: adminAuth.authorized,
    rawToken: verification.token.code,
    userId: cleanUserId(verification.token.code),
    token: verification.token,
  };
}

export function normalizeBrokerPermissionName(broker: string): 'DELTA' | 'DHAN' | 'MT5' {
  const b = (broker || '').toUpperCase().trim();
  if (b === 'METATRADER' || b === 'MT5') return 'MT5';
  if (b === 'DHAN') return 'DHAN';
  return 'DELTA';
}

export function isBrokerAllowedForUser(auth: RequestAuthResult, broker: string): boolean {
  if (auth.isAdmin || !auth.token?.allowed_brokers || auth.token.allowed_brokers.length === 0) {
    return true;
  }
  const upper = (broker || '').toUpperCase().trim();
  if (
    (upper === 'UPSTOX' || upper === 'OPENALGO' || upper === 'ZERODHA' || upper === 'ANGELONE') &&
    auth.token.allowed_brokers.includes('DHAN')
  ) {
    return true;
  }
  const normalized = normalizeBrokerPermissionName(broker);
  return auth.token.allowed_brokers.includes(normalized);
}

const PLAN_ORDER: Record<'BASIC' | 'PRO' | 'PREMIUM' | 'INSTITUTIONAL', number> = {
  BASIC: 1,
  PRO: 2,
  PREMIUM: 3,
  INSTITUTIONAL: 4,
};

export function isPlanTierAtLeast(
  auth: RequestAuthResult,
  required: 'BASIC' | 'PRO' | 'PREMIUM' | 'INSTITUTIONAL'
): boolean {
  if (auth.isAdmin) return true;
  const current = auth.token?.plan_tier || 'PRO';
  return PLAN_ORDER[current] >= PLAN_ORDER[required];
}

export function isStrategyAllowedForUser(auth: RequestAuthResult, strategy: string): boolean {
  if (auth.isAdmin || !auth.token?.allowed_strategies || auth.token.allowed_strategies.length === 0) {
    return true;
  }
  return auth.token.allowed_strategies.includes(strategy as any);
}

export function isTimeframeAllowedForUser(auth: RequestAuthResult, timeframe: string): boolean {
  if (auth.isAdmin || !auth.token?.allowed_timeframes || auth.token.allowed_timeframes.length === 0) {
    return true;
  }
  return auth.token.allowed_timeframes.includes(timeframe as any);
}
