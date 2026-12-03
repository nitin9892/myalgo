import { NextRequest, NextResponse } from 'next/server';
import { requireAuthorizedUser } from '@/lib/auth/requestAuth';
import { DEFAULT_NSE_PARAMS, runHonestNseBacktest } from '@/lib/india/strategies';
import { NseStrategyParams } from '@/lib/india/types';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => ({}));
    const auth = await requireAuthorizedUser(request, body);
    if (!auth.authorized) {
      return NextResponse.json(
        { success: false, error: auth.error || 'Unauthorized access code.' },
        { status: 401 }
      );
    }

    const params: NseStrategyParams = {
      ...DEFAULT_NSE_PARAMS,
      strategyId: body.strategyId || DEFAULT_NSE_PARAMS.strategyId,
      symbol: String(body.symbol || 'RELIANCE').trim().toUpperCase(),
      timeframe: (body.timeframe === '15m' || body.timeframe === '1h' ? body.timeframe : '5m') as '5m' | '15m' | '1h',
      days: Math.max(5, Math.min(55, Number(body.days || 15))),
      capital: Math.max(25_000, Number(body.capital || 500_000)),
      riskPerTradePct: Math.max(0.1, Math.min(5, Number(body.riskPerTradePct || 0.5))),
      maxLeverage: Math.max(1, Math.min(10, Number(body.maxLeverage || 3.0))),
      stopAtrMult: Math.max(0.5, Math.min(5, Number(body.stopAtrMult || 1.5))),
      trailAtrMult: Math.max(0.5, Math.min(6, Number(body.trailAtrMult || 2.0))),
      targetRr: Math.max(1, Math.min(6, Number(body.targetRr || 2.0))),
      maxTradesPerDay: Math.max(1, Math.min(10, Number(body.maxTradesPerDay || 3))),
      maxDailyLossPct: Math.max(0.5, Math.min(10, Number(body.maxDailyLossPct || 1.5))),
      costPctPerSide: Math.max(0, Math.min(0.5, Number(body.costPctPerSide ?? 0.03))),
      slippagePct: Math.max(0, Math.min(0.5, Number(body.slippagePct ?? 0.02))),
      allowShort: body.allowShort !== false,
    };

    const result = await runHonestNseBacktest(params);
    return NextResponse.json(result);
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || 'NSE Backtest failed' },
      { status: 500 }
    );
  }
}
