import { NextResponse } from 'next/server';
import { getAdminAuthFromRequest } from '@/lib/auth/admin';
import { runRealMarketBacktest, BacktestParams } from '@/lib/backtest/engine';

export const dynamic = 'force-dynamic';

function calculateAutoLeverage(strategy: string, riskPct: number): number {
  let avgSlPct = 0.4; // 0.4% for Strategy B scalping
  if (strategy === 'Strategy C') avgSlPct = 0.6; // 0.6% for NY FVG Trend Bot
  if (strategy === 'Strategy A') avgSlPct = 1.2; // 1.2% for momentum

  const raw = Math.ceil(riskPct / avgSlPct);
  return Math.min(50, Math.max(1, raw));
}

export async function POST(request: Request) {
  try {
    const adminAuth = getAdminAuthFromRequest(request);
    if (!adminAuth.authorized) {
      return NextResponse.json(
        { success: false, error: 'Unauthorized: Real Market Backtesting is restricted to verified administrators.' },
        { status: 401 }
      );
    }

    const body = await request.json();
    const strategy = body.strategy || 'Strategy C';
    const riskPct = Math.min(25, Math.max(0.25, Number(body.perTradeRiskPct || 2)));
    const initialCapital = Math.max(100, Number(body.initialCapital || 10000));

    let leverage = Number(body.leverage);
    if (!leverage || body.autoLeverage) {
      leverage = calculateAutoLeverage(strategy, riskPct);
    }

    const params: BacktestParams = {
      strategy,
      symbol: body.symbol || 'BTCUSD',
      timeframe: (body.timeframe as any) || '1m',
      days: Math.min(60, Math.max(1, Number(body.days || 7))),
      initialCapital,
      perTradeRiskPct: riskPct,
      leverage,
      maxTradesPerDay: Number(body.maxTradesPerDay || (strategy === 'Strategy C' ? 5 : 3)),
      trailingEnabled: body.trailingEnabled ?? true,
    };

    const results = await runRealMarketBacktest(params);
    return NextResponse.json({
      success: true,
      autoLeverage: leverage,
      results,
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message || 'Backtest execution failed' },
      { status: 500 }
    );
  }
}
