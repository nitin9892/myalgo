import { NextResponse } from 'next/server';
import { getAdminSupabase } from '@/lib/supabase';
import { DEFAULT_MASTER_STRATEGY } from '@/lib/strategy/executor';
import { saveRiskConfiguration, getRiskConfiguration } from '@/lib/risk/engine';
import {
  requireAuthorizedUser,
  isBrokerAllowedForUser,
  isStrategyAllowedForUser,
  isTimeframeAllowedForUser,
} from '@/lib/auth/requestAuth';

export const dynamic = 'force-dynamic';

async function loadUserStrategy(userId: string) {
  const supabase = getAdminSupabase();
  try {
    const { data: scopedLog } = await supabase
      .from('system_logs')
      .select('metadata')
      .eq('source', `USER_STRATEGY_${userId}`)
      .order('timestamp', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (scopedLog?.metadata) {
      return scopedLog.metadata;
    }

    // Legacy fallback: check strategies table if single-tenant row matches userId or default
    const { data: rows } = await supabase
      .from('strategies')
      .select('*')
      .order('updated_at', { ascending: false })
      .limit(10);

    if (rows && rows.length > 0) {
      const owned = rows.find((r: any) => r.parameters?.user_id === userId);
      if (owned) return owned;
    }
  } catch {}

  return {
    ...DEFAULT_MASTER_STRATEGY,
    id: `strategy-${userId}`,
    parameters: {
      ...DEFAULT_MASTER_STRATEGY.params,
      user_id: userId,
    },
  };
}

export async function GET(request: Request) {
  try {
    const auth = await requireAuthorizedUser(request);
    if (!auth.authorized) {
      return NextResponse.json({ success: false, message: auth.error || 'Unauthorized' }, { status: 401 });
    }

    const strategy = await loadUserStrategy(auth.userId);
    return NextResponse.json({ success: true, userId: auth.userId, strategy });
  } catch (err: any) {
    return NextResponse.json({ success: false, message: err.message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const auth = await requireAuthorizedUser(request, body);
    if (!auth.authorized) {
      return NextResponse.json({ success: false, message: auth.error || 'Unauthorized' }, { status: 401 });
    }

    const strategyName = body.name || body.strategy || 'Strategy C';
    const brokerName = body.broker_name || 'DELTA';
    const selectedTimeframe = body.timeframe || body.parameters?.timeframe || '5m';

    if (!isBrokerAllowedForUser(auth, brokerName)) {
      return NextResponse.json({ success: false, error: `Forbidden: Broker ${brokerName} is not permitted for your access code.` }, { status: 403 });
    }
    if (!isStrategyAllowedForUser(auth, strategyName)) {
      return NextResponse.json({ success: false, error: `Forbidden: ${strategyName} is not permitted for your access code.` }, { status: 403 });
    }
    if (!isTimeframeAllowedForUser(auth, selectedTimeframe)) {
      return NextResponse.json({ success: false, error: `Forbidden: Timeframe ${selectedTimeframe} is not permitted for your access code.` }, { status: 403 });
    }

    const supabase = getAdminSupabase();
    const existingRisk = await getRiskConfiguration(auth.userId);
    const prevStrategy = await loadUserStrategy(auth.userId);

    const symbolsArray = Array.isArray(body.symbols)
      ? body.symbols
      : (body.symbol ? String(body.symbol).split(',').map((x: string) => x.trim()).filter(Boolean) : ['BTCUSD']);
    const symbol = symbolsArray.join(',');

    // Preserve user's configured risk values unless explicitly sent in body
    const hasDailyLoss = body.dailyLossPct !== undefined || body.daily_loss_pct !== undefined;
    const hasPerTradeRisk = body.perTradeRiskPct !== undefined || body.per_trade_risk_pct !== undefined;
    const hasMaxOpen = body.maxOpenTrades !== undefined || body.max_open_trades !== undefined;

    const dailyLossPct = hasDailyLoss ? Number(body.dailyLossPct ?? body.daily_loss_pct) : existingRisk.maxDailyLossPct;
    const perTradeRiskPct = hasPerTradeRisk ? Number(body.perTradeRiskPct ?? body.per_trade_risk_pct) : existingRisk.perTradeRiskPct;
    const maxOpenTrades = hasMaxOpen ? Number(body.maxOpenTrades ?? body.max_open_trades) : existingRisk.maxOpenTrades;
    const maxTradesPerDay = Number(body.maxTradesPerDay ?? body.max_trades_per_day ?? prevStrategy?.parameters?.max_trades_per_day ?? (strategyName === 'Strategy C' ? 5 : 3));
    const leverageMode = String(body.leverageMode || body.leverage_mode || prevStrategy?.parameters?.leverage_mode || 'MANUAL').toUpperCase() === 'DYNAMIC' ? 'DYNAMIC' : 'MANUAL';
    const leverage = Number(body.leverage ?? prevStrategy?.parameters?.leverage ?? 10);

    if (hasDailyLoss || hasPerTradeRisk || hasMaxOpen) {
      await saveRiskConfiguration({
        maxDailyLossPct: dailyLossPct,
        perTradeRiskPct: perTradeRiskPct,
        maxOpenTrades: maxOpenTrades,
      }, auth.userId);
    }

    const strategyRecord = {
      id: `strategy-${auth.userId}`,
      name: strategyName,
      broker_name: brokerName,
      symbol,
      timeframe: selectedTimeframe,
      strategy_type: 'CUSTOM_WEBHOOK',
      is_active: body.is_active !== undefined ? Boolean(body.is_active) : (prevStrategy?.is_active ?? true),
      paper_trading: body.paper_trading !== undefined ? Boolean(body.paper_trading) : false,
      parameters: {
        user_id: auth.userId,
        symbols: symbolsArray,
        timeframe: selectedTimeframe,
        daily_loss_pct: dailyLossPct,
        per_trade_risk_pct: perTradeRiskPct,
        max_trades_per_day: maxTradesPerDay,
        max_open_trades: maxOpenTrades,
        leverage_mode: leverageMode,
        leverage,
        trailing_rule: '35% SL trail per 100% favorable move',
        ...(body.params || {}),
      },
      updated_at: new Date().toISOString(),
    };

    // Persist authoritative per-user strategy snapshot in system_logs
    await supabase.from('system_logs').insert({
      level: 'INFO',
      source: `USER_STRATEGY_${auth.userId}`,
      message: `[${auth.userId}] Strategy Configured: ${strategyName} (${brokerName}) on ${symbol} [${selectedTimeframe}]`,
      metadata: { ...strategyRecord, userId: auth.userId },
    });

    await supabase.from('system_logs').insert({
      level: 'INFO',
      source: 'STRATEGY_CONFIG',
      message: `[${auth.userId}] Active Strategy: [${strategyName}] on ${symbol} (${selectedTimeframe}) | Daily Loss: ${dailyLossPct}% | Risk/Trade: ${perTradeRiskPct}% | Max Trades/Day: ${maxTradesPerDay}`,
      metadata: { ...strategyRecord, userId: auth.userId },
    });

    return NextResponse.json({ success: true, userId: auth.userId, strategy: strategyRecord });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const body = await request.json();
    const auth = await requireAuthorizedUser(request, body);
    if (!auth.authorized) {
      return NextResponse.json({ success: false, message: auth.error || 'Unauthorized' }, { status: 401 });
    }

    const isActive = body.is_active !== undefined ? Boolean(body.is_active) : (body.isActive !== undefined ? Boolean(body.isActive) : true);
    const supabase = getAdminSupabase();

    const current = await loadUserStrategy(auth.userId);
    const updatedRecord = {
      ...current,
      id: `strategy-${auth.userId}`,
      is_active: isActive,
      parameters: {
        ...(current.parameters || current.params || {}),
        user_id: auth.userId,
      },
      updated_at: new Date().toISOString(),
    };

    await supabase.from('system_logs').insert({
      level: 'INFO',
      source: `USER_STRATEGY_${auth.userId}`,
      message: `[${auth.userId}] Algo Switch toggled to: ${isActive ? 'ON (ACTIVE)' : 'OFF (PAUSED)'}`,
      metadata: { ...updatedRecord, userId: auth.userId },
    });

    await supabase.from('system_logs').insert({
      level: 'INFO',
      source: 'ALGO_SWITCH',
      message: `[${auth.userId}] Algo Switch toggled to: ${isActive ? 'ON 🟢 (ACTIVE)' : 'OFF ⚪ (PAUSED)'}`,
      metadata: { is_active: isActive, strategyId: updatedRecord.id, userId: auth.userId },
    });

    return NextResponse.json({
      success: true,
      userId: auth.userId,
      is_active: isActive,
      strategy: updatedRecord,
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
