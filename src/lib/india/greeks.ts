/**
 * Black-Scholes Option Pricing & Greeks Engine + Derivatives OI Activity Classifier
 * Uses RBI 91-Day T-Bill Risk-Free benchmark (r = 6.5%) for NSE Index/Stock Options.
 */

function normPdf(x: number): number {
  return Math.exp(-0.5 * x * x) / Math.sqrt(2 * Math.PI);
}

function normCdf(x: number): number {
  const sign = x < 0 ? -1 : 1;
  const absX = Math.abs(x) / Math.sqrt(2);
  const t = 1 / (1 + 0.3275911 * absX);
  const erf =
    1 -
    (((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t +
      0.254829592) *
      t) *
      Math.exp(-absX * absX);
  return 0.5 * (1 + sign * erf);
}

export interface OptionGreeks {
  delta: number;
  gamma: number;
  thetaDaily: number;
  vegaPerPct: number;
}

export function calculateBlackScholesGreeks(params: {
  spot: number;
  strike: number;
  daysToExpiry: number;
  ivPct: number;
  type: 'CE' | 'PE';
  riskFreeRate?: number;
}): OptionGreeks {
  const S = Math.max(1, params.spot);
  const K = Math.max(1, params.strike);
  const T = Math.max(1 / 365, params.daysToExpiry / 365);
  const sigma = Math.max(0.05, Math.min(2.0, (params.ivPct || 15) / 100));
  const r = params.riskFreeRate ?? 0.065;

  const sqrtT = Math.sqrt(T);
  const d1 = (Math.log(S / K) + (r + 0.5 * sigma * sigma) * T) / (sigma * sqrtT);
  const d2 = d1 - sigma * sqrtT;
  const nd1 = normPdf(d1);

  const delta = params.type === 'CE' ? normCdf(d1) : normCdf(d1) - 1;
  const gamma = nd1 / (S * sigma * sqrtT);
  const thetaAnnual =
    params.type === 'CE'
      ? -(S * nd1 * sigma) / (2 * sqrtT) - r * K * Math.exp(-r * T) * normCdf(d2)
      : -(S * nd1 * sigma) / (2 * sqrtT) + r * K * Math.exp(-r * T) * normCdf(-d2);
  const thetaDaily = thetaAnnual / 365;
  const vegaPerPct = (S * nd1 * sqrtT) / 100;

  return {
    delta: Number(delta.toFixed(3)),
    gamma: Number(gamma.toFixed(5)),
    thetaDaily: Number(thetaDaily.toFixed(2)),
    vegaPerPct: Number(vegaPerPct.toFixed(2)),
  };
}

export type OiActivityRegime =
  | 'LONG_BUILDUP'
  | 'SHORT_BUILDUP'
  | 'SHORT_COVERING'
  | 'LONG_UNWINDING'
  | 'NEUTRAL';

export function classifyOiActivity(
  priceChangePct: number,
  callOiChangeTotal: number,
  putOiChangeTotal: number
): OiActivityRegime {
  const netPutMinusCall = putOiChangeTotal - callOiChangeTotal;
  if (priceChangePct >= 0.25) {
    return netPutMinusCall >= 0 ? 'LONG_BUILDUP' : 'SHORT_COVERING';
  }
  if (priceChangePct <= -0.25) {
    return netPutMinusCall <= 0 ? 'SHORT_BUILDUP' : 'LONG_UNWINDING';
  }
  return 'NEUTRAL';
}
