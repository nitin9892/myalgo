import { getAdminSupabase } from '../supabase';
import { getBrokerAdapter } from '../brokers';
import { evaluatePrevDayBreakout, ActivePositionState, KeyLevels, BreakoutStrategyParams } from './prev_day_breakout';
import { evaluatePhantomICTStrategy } from './phantom_ict';
import { evaluateNyFvgTrendStrategy } from './ny_fvg_trend';
import { calculateDynamicTrailingSL } from './trailing';
import {
  getRiskConfiguration,
  evaluateDailyLossAndKillSwitch,
  calculateDynamicPositionSize,
  calculateSmartLeverage,
  getISTCycleStartTime,
} from '../risk/engine';
import { BrokerType } from '../brokers/types';
import { loadUserBrokerCredsAsync } from '../brokers/store';
import { verifyAccessTokenStatusOnly } from '../auth/tokenStorage';
import { normalizeBrokerPermissionName } from '../auth/requestAuth';

export interface SingleStrategyConfig {
  id: string;
  name: string;
  broker_name: BrokerType;
  symbol: string;
  timeframe: string;
  is_active: boolean;
  paper_trading: boolean;
  params: {
    sl_candle_mode: 'signal_candle' | 'prev_candle';
    max_trades_per_day: number;
    lot_size: number;
    trail_step_points: number;
    trail_amount_points: number;
    session_start: string;
    no_trade_start: string;
    no_trade_end: string;
    square_off_time: string;
    prev_high?: number;
    prev_low?: number;
    prev_close?: number;
    symbols?: string[];
    [key: string]: any;
  };
}

export const DEFAULT_MASTER_STRATEGY: SingleStrategyConfig = {
  id: 'strategy-default',
  name: 'Strategy C',
  broker_name: 'DELTA',
  symbol: 'BTCUSD',
  timeframe: '5m',
  is_active: false,
  paper_trading: false,
  params: {
    sl_candle_mode: 'signal_candle',
    max_trades_per_day: 5,
    lot_size: 1,
    trail_step_points: 10,
    trail_amount_points: 3,
    session_start: '00:00',
    no_trade_start: '00:00',
    no_trade_end: '00:00',
    square_off_time: '23:59',
    leverage_mode: 'MANUAL',
    leverage: 10,
  },
};

interface ParsedTradeMeta {
  initialSlPrice?: number;
  trailingMilestones?: number;
  highestFavorable?: number;
}

function parseTradeMeta(notes?: string | null): ParsedTradeMeta {
  if (!notes) return {};
  const match = String(notes).match(/\[META:(\{.*?\})\]/);
  if (!match) return {};
  try {
    return JSON.parse(match[1]);
  } catch {
    return {};
  }
}

function buildTradeNotes(userId: string, label: string, meta: ParsedTradeMeta): string {
  const cleanLabel = label.replace(/\[UID:[^\]]+\]/g, '').replace(/\[META:\{.*?\}\]/g, '').trim();
  return `[UID:${userId}] ${cleanLabel} [META:${JSON.stringify(meta)}]`;
}

async function resolveKeyLevels(
  adapter: any,
  symbol: string,
  candles: any[],
  currentPrice: number,
  params: any
): Promise<KeyLevels> {
  let prevHigh = Number(params?.prev_high);
  let prevLow = Number(params?.prev_low);
  let prevClose = Number(params?.prev_close);

  if (prevHigh > 0 && prevLow > 0 && prevClose > 0) {
    return { prevHigh, prevLow, prevClose };
  }

  try {
    const dailyCandles = await adapter.getLatestCandles(symbol, '1d', 5);
    if (dailyCandles && dailyCandles.length >= 2) {
      const yesterday = dailyCandles[dailyCandles.length - 2];
      if (yesterday && yesterday.high > 0 && yesterday.low > 0 && yesterday.close > 0) {
        return {
          prevHigh: Number(yesterday.high.toFixed(4)),
          prevLow: Number(yesterday.low.toFixed(4)),
          prevClose: Number(yesterday.close.toFixed(4)),
        };
      }
    }
  } catch {}

  if (candles && candles.length >= 15) {
    const lookback = candles.slice(0, Math.max(1, candles.length - 10));
    prevHigh = Math.max(...lookback.map((c) => c.high));
    prevLow = Math.min(...lookback.map((c) => c.low));
    prevClose = lookback[lookback.length - 1]?.close || currentPrice;
    return {
      prevHigh: Number(prevHigh.toFixed(4)),
      prevLow: Number(prevLow.toFixed(4)),
      prevClose: Number(prevClose.toFixed(4)),
    };
  }

  return {
    prevHigh: Number((currentPrice * 1.015).toFixed(4)),
    prevLow: Number((currentPrice * 0.985).toFixed(4)),
    prevClose: Number(currentPrice.toFixed(4)),
  };
}

async function runSingleUserTradingCycle(userId: string) {
  const supabase = getAdminSupabase();
  const logs: string[] = [];

  try {
    // 0. Access Token Permission Check (skip only for explicit 'ADMIN')
    if (userId !== 'ADMIN') {
      const verification = await verifyAccessTokenStatusOnly(userId);
      if (!verification.valid || !verification.token) {
        logs.push(`[${userId}] Execution skipped: ${verification.message}`);
        return { success: false, count: 0, logs };
      }

      // 1. Fetch User Strategy
      const { data: stratLog } = await supabase
        .from('system_logs')
        .select('metadata')
        .eq('source', `USER_STRATEGY_${userId}`)
        .order('timestamp', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (!stratLog?.metadata) {
        logs.push(`[${userId}] No strategy configured yet.`);
        return { success: true, count: 0, logs };
      }

      const raw = stratLog.metadata;
      const masterStrategy: SingleStrategyConfig = {
        id: raw.id || `strategy-${userId}`,
        name: raw.name || 'Strategy C',
        broker_name: (raw.broker_name as BrokerType) || 'DELTA',
        symbol: raw.symbol || 'BTCUSD',
        timeframe: raw.timeframe || '5m',
        is_active: Boolean(raw.is_active),
        paper_trading: Boolean(raw.paper_trading),
        params: { ...DEFAULT_MASTER_STRATEGY.params, ...(raw.parameters || raw.params || {}) },
      };

      const tokenPerm = verification.token;
      const normalizedBroker = normalizeBrokerPermissionName(masterStrategy.broker_name);
      if (tokenPerm.allowed_brokers && !tokenPerm.allowed_brokers.includes(normalizedBroker)) {
        logs.push(`[${userId}] Broker ${masterStrategy.broker_name} not allowed for this access code.`);
        return { success: false, count: 0, logs };
      }
      if (tokenPerm.allowed_strategies && !tokenPerm.allowed_strategies.includes(masterStrategy.name as any)) {
        logs.push(`[${userId}] Strategy ${masterStrategy.name} not allowed for this access code.`);
        return { success: false, count: 0, logs };
      }

      if (!masterStrategy.is_active) {
        logs.push(`⚪ ALGO SWITCH OFF: [${masterStrategy.name}] paused for ${userId}.`);
        return { success: true, count: 0, logs, algoPaused: true };
      }

      return await executeUserStrategy(userId, masterStrategy, logs);
    }

    // Admin fallback legacy lookup
    return { success: true, count: 0, logs: ['Global cron scanned active user cycles.'] };
  } catch (err: any) {
    logs.push(`[${userId}] Engine Error: ${err.message}`);
    return { success: false, error: err.message, logs };
  }
}

async function executeUserStrategy(userId: string, masterStrategy: SingleStrategyConfig, logs: string[]) {
  const supabase = getAdminSupabase();

  // 1. Risk Engine & Kill Switch Check
  const riskConfig = await getRiskConfiguration(userId);
  const riskEval = await evaluateDailyLossAndKillSwitch(
    riskConfig.walletBalance,
    riskConfig.maxDailyLossPct,
    userId
  );

  if (riskConfig.killSwitchActive || riskEval.killSwitchTriggered) {
    const reason = riskConfig.killSwitchReason || `Daily Loss Limit (-${riskConfig.maxDailyLossPct}%) breached`;
    logs.push(`🚨 KILL SWITCH ACTIVE (${userId}): Trading halted. (${reason})`);
    return { success: false, killSwitchActive: true, count: 0, logs };
  }

  // 2. Load strictly this user's saved broker credentials
  const userCreds = await loadUserBrokerCredsAsync(userId);
  const brokerCreds = userCreds[masterStrategy.broker_name];
  if (!brokerCreds && !masterStrategy.paper_trading) {
    logs.push(`[${userId}] Broker ${masterStrategy.broker_name} not connected in /brokers. Skipping live execution.`);
    return { success: false, count: 0, logs };
  }

  const adapter = getBrokerAdapter(masterStrategy.broker_name, brokerCreds);
  const targetSymbols: string[] = (masterStrategy.params?.symbols && Array.isArray(masterStrategy.params.symbols) && masterStrategy.params.symbols.length > 0)
    ? masterStrategy.params.symbols
    : masterStrategy.symbol.split(',').map((x: string) => x.trim()).filter(Boolean);

  const p = masterStrategy.params;
  const strategyParams: BreakoutStrategyParams = {
    slCandleMode: p.sl_candle_mode || 'signal_candle',
    maxTradesPerDay: p.max_trades_per_day || (masterStrategy.name === 'Strategy C' ? 5 : 3),
    lotSize: p.lot_size || 50,
    trailStepPoints: p.trail_step_points || 10,
    trailAmountPoints: p.trail_amount_points || 3,
    sessionStart: p.session_start || '09:15',
    noTradeStart: p.no_trade_start || '11:00',
    noTradeEnd: p.no_trade_end || '13:00',
    squareOffTime: p.square_off_time || '15:30',
  };

  // Load this user's open trades from DB
  const { data: openTradesRaw } = await supabase
    .from('trades')
    .select('*')
    .eq('status', 'OPEN');
  const userOpenTrades = (openTradesRaw || []).filter((t: any) => String(t.notes || '').includes(`[UID:${userId}]`));

  const cycleStart = getISTCycleStartTime(1);
  const { data: todayTradesRaw } = await supabase
    .from('trades')
    .select('id, notes')
    .gte('entry_time', cycleStart.toISOString());
  let todayTradeCount = (todayTradesRaw || []).filter((t: any) => String(t.notes || '').includes(`[UID:${userId}]`)).length;

  const maxTradesPerDay = strategyParams.maxTradesPerDay;
  const maxOpenTrades = Math.max(1, riskConfig.maxOpenTrades || 1);
  const candleCount = masterStrategy.name === 'Strategy C' ? 300 : 100;
  let actionsCount = 0;

  // Iterate ALL selected symbols (not just index 0!)
  for (const activeSymbol of targetSymbols) {
    try {
      const candles = await adapter.getLatestCandles(activeSymbol, masterStrategy.timeframe || '5m', candleCount);
      if (!candles || candles.length < 5) {
        logs.push(`[${masterStrategy.name}] Waiting for candle data for ${activeSymbol}.`);
        continue;
      }

      const latestCandle = candles[candles.length - 1];
      const currentPrice = latestCandle.close;
      const activeTrade = userOpenTrades.find((t: any) => String(t.symbol).toUpperCase() === activeSymbol.toUpperCase()) || null;

      let activePosState: ActivePositionState | null = null;
      let existingMeta: ParsedTradeMeta = {};

      if (activeTrade) {
        existingMeta = parseTradeMeta(activeTrade.notes);
        const origInitialSl = Number(existingMeta.initialSlPrice || activeTrade.stop_loss);
        const entryPx = Number(activeTrade.entry_price);
        const isBuy = activeTrade.side === 'BUY';
        const currentFavPts = isBuy ? Math.max(0, latestCandle.high - entryPx) : Math.max(0, entryPx - latestCandle.low);
        const highestFav = Math.max(Number(existingMeta.highestFavorable || 0), currentFavPts);

        activePosState = {
          tradeId: activeTrade.id,
          symbol: activeSymbol,
          side: activeTrade.side as 'BUY' | 'SELL',
          entryPrice: entryPx,
          initialSlPrice: origInitialSl,
          initialSlPoints: Math.abs(entryPx - origInitialSl),
          initialTargetPrice: Number(activeTrade.take_profit),
          currentSlPrice: Number(activeTrade.stop_loss),
          currentTargetPrice: Number(activeTrade.take_profit),
          trailingMilestones: Number(existingMeta.trailingMilestones || 0),
          highestFavorablePoints: highestFav,
          entryTime: activeTrade.entry_time,
        };
      }

      const levels = await resolveKeyLevels(adapter, activeSymbol, candles, currentPrice, masterStrategy.params);
      let evalRes;

      if (masterStrategy.name === 'Strategy B') {
        evalRes = evaluatePhantomICTStrategy(candles, activePosState, currentPrice, {
          riskRewardRatio: 3.5,
          breakevenTriggerRR: 1.5,
          trailTriggerRR: 2.5,
          maxTradesPerDay,
        });
      } else if (masterStrategy.name === 'Strategy C') {
        evalRes = evaluateNyFvgTrendStrategy(candles, activePosState, currentPrice, {
          riskRewardRatio: 3.0,
          maxTradesPerDay,
        });
      } else {
        evalRes = evaluatePrevDayBreakout(candles, levels, strategyParams, activePosState, currentPrice);
      }

      // 4.1 EXIT TRIGGER
      if (activeTrade && activePosState && evalRes.exitSignal?.shouldExit) {
        const exitReason = evalRes.exitSignal.reason || 'MANUAL_EXIT';
        const exitPrice = evalRes.exitSignal.exitPrice || currentPrice;
        const entryPrice = Number(activeTrade.entry_price);
        const qty = Number(activeTrade.quantity);
        const isBuy = activeTrade.side === 'BUY';
        const exitSide = isBuy ? 'SELL' : 'BUY';

        const exitOrder = await adapter.placeOrder({
          symbol: activeSymbol,
          side: exitSide,
          quantity: qty,
          orderType: 'MARKET',
          paperTrade: masterStrategy.paper_trading,
        });

        if (!exitOrder.success) {
          logs.push(`⚠️ EXIT ORDER FAILED for ${activeSymbol}: ${exitOrder.message}`);
          continue;
        }

        const settledExit = exitOrder.price > 0 ? exitOrder.price : exitPrice;
        const pnl = isBuy ? (settledExit - entryPrice) * qty : (entryPrice - settledExit) * qty;
        const pnlPct = entryPrice > 0 && qty > 0 ? (pnl / (entryPrice * qty)) * 100 : 0;

        await supabase
          .from('trades')
          .update({
            status: 'CLOSED',
            exit_price: settledExit,
            exit_time: new Date().toISOString(),
            pnl: Number(pnl.toFixed(2)),
            pnl_percentage: Number(pnlPct.toFixed(2)),
            notes: buildTradeNotes(userId, `Closed via ${exitReason} @ ${settledExit}`, existingMeta),
          })
          .eq('id', activeTrade.id);

        await supabase.from('system_logs').insert({
          level: 'TRADE_SIGNAL',
          source: `EXIT_${masterStrategy.broker_name}`,
          message: `[${userId}] [${masterStrategy.name}] CLOSED ${activeSymbol}: ${exitReason} @ ${settledExit} | P&L: ₹${pnl.toFixed(2)}`,
          metadata: { userId, activeSymbol, exitReason, exitPrice: settledExit, pnl },
        });

        logs.push(`EXIT ${activeSymbol}: ${exitReason} @ ${settledExit} (P&L: ₹${pnl.toFixed(2)})`);
        actionsCount++;
        continue;
      }

      // 4.2 TRAILING SL UPDATE (+35% SL trail at every +100% 1R move using preserved original initialSlPrice)
      if (activeTrade && activePosState) {
        let trailUpdate = evalRes.trailingUpdate;
        if (!trailUpdate) {
          const isBuy = activePosState.side === 'BUY';
          const favPrice = isBuy
            ? activePosState.entryPrice + (activePosState.highestFavorablePoints || 0)
            : activePosState.entryPrice - (activePosState.highestFavorablePoints || 0);
          const dynTrail = calculateDynamicTrailingSL(
            isBuy,
            activePosState.entryPrice,
            activePosState.initialSlPrice,
            activePosState.currentSlPrice,
            favPrice
          );
          if (dynTrail.shouldTrail) {
            trailUpdate = {
              newSl: dynTrail.newSl,
              newTarget: activePosState.currentTargetPrice,
              milestone: dynTrail.milestone,
              pointsTrailed: dynTrail.pointsTrailed,
            };
          }
        }

        const updatedMeta: ParsedTradeMeta = {
          initialSlPrice: activePosState.initialSlPrice,
          highestFavorable: activePosState.highestFavorablePoints,
          trailingMilestones: trailUpdate ? trailUpdate.milestone : activePosState.trailingMilestones,
        };

        if (trailUpdate) {
          await supabase
            .from('trades')
            .update({
              stop_loss: trailUpdate.newSl,
              take_profit: trailUpdate.newTarget,
              notes: buildTradeNotes(userId, `Trailed SL to ${trailUpdate.newSl} (Milestone #${trailUpdate.milestone})`, updatedMeta),
            })
            .eq('id', activeTrade.id);

          await supabase.from('system_logs').insert({
            level: 'INFO',
            source: 'TRAILING_ENGINE',
            message: `[${userId}] [${masterStrategy.name}] TRAILING #${trailUpdate.milestone} (${activeSymbol}): SL trailed by +${trailUpdate.pointsTrailed} pts to ${trailUpdate.newSl}`,
            metadata: { userId, activeSymbol, ...trailUpdate },
          });

          logs.push(`TRAIL ${activeSymbol}: Milestone #${trailUpdate.milestone} -> SL ${trailUpdate.newSl}`);
          actionsCount++;
        } else if ((activePosState.highestFavorablePoints || 0) > Number(existingMeta.highestFavorable || 0)) {
          await supabase
            .from('trades')
            .update({
              notes: buildTradeNotes(userId, `Tracking Peak Favorable`, updatedMeta),
            })
            .eq('id', activeTrade.id);
        }
        continue;
      }

      // 4.3 CHECK LIMITS BEFORE NEW ENTRY
      const effectiveMaxDaily = maxTradesPerDay ?? 3;
      if (todayTradeCount >= effectiveMaxDaily) {
        logs.push(`[${activeSymbol}] Daily max trades limit (${effectiveMaxDaily}) reached.`);
        continue;
      }
      if (userOpenTrades.length >= maxOpenTrades) {
        logs.push(`[${activeSymbol}] Max open positions limit (${maxOpenTrades}) reached.`);
        continue;
      }

      // 4.4 ENTRY SIGNAL
      if (!activeTrade && evalRes.signal) {
        const signal = evalRes.signal;
        const entryPrice = evalRes.entryPrice || currentPrice;
        const stopLoss = evalRes.stopLoss || 0;
        const takeProfit = evalRes.target || 0;
        const slPoints = evalRes.slPoints || Math.abs(entryPrice - stopLoss);

        const isManual = String(p.leverage_mode || '').toUpperCase() === 'MANUAL';
        let appliedLeverage: number;
        let levTag = '';

        if (isManual) {
          appliedLeverage = Math.max(1, Math.min(100, Number(p.leverage) || 10));
          levTag = `Manual ${appliedLeverage}x`;
        } else {
          const smart = calculateSmartLeverage(
            riskConfig.walletBalance,
            entryPrice,
            stopLoss,
            masterStrategy.broker_name,
            activeSymbol
          );
          appliedLeverage = smart.leverage;
          levTag = smart.reason;
        }

        const sizing = calculateDynamicPositionSize(
          riskConfig.walletBalance,
          riskConfig.perTradeRiskPct,
          slPoints,
          activeSymbol,
          masterStrategy.broker_name
        );

        const orderResult = await adapter.placeOrder({
          symbol: activeSymbol,
          side: signal,
          quantity: sizing.quantity,
          orderType: 'MARKET',
          price: entryPrice,
          stopLoss,
          takeProfit,
          paperTrade: masterStrategy.paper_trading,
          leverage: appliedLeverage,
        });

        if (orderResult.success) {
          const setupTag = evalRes.setupName ? `[${evalRes.setupName}]` : `[${masterStrategy.name}]`;
          const filledPrice = orderResult.price > 0 ? orderResult.price : entryPrice;
          const initialMeta: ParsedTradeMeta = {
            initialSlPrice: stopLoss,
            trailingMilestones: 0,
            highestFavorable: 0,
          };

          const { data: inserted } = await supabase.from('trades').insert({
            strategy_id: masterStrategy.id,
            broker_name: masterStrategy.broker_name,
            symbol: activeSymbol,
            side: signal,
            quantity: orderResult.quantity || sizing.quantity,
            entry_price: filledPrice,
            stop_loss: stopLoss,
            take_profit: takeProfit,
            status: 'OPEN',
            paper_trade: masterStrategy.paper_trading,
            broker_order_id: orderResult.orderId,
            notes: buildTradeNotes(userId, `${setupTag} ${evalRes.signalReason} | ${levTag}`, initialMeta),
          }).select().maybeSingle();

          if (inserted) userOpenTrades.push(inserted);
          todayTradeCount++;

          await supabase.from('system_logs').insert({
            level: 'TRADE_SIGNAL',
            source: `ENGINE_${masterStrategy.broker_name}`,
            message: `[${userId}] [${masterStrategy.name}] ${setupTag} ENTRY: ${signal} ${sizing.quantity} ${activeSymbol} @ ${filledPrice} (SL: ${stopLoss}, TP: ${takeProfit}) | Risk: ₹${sizing.effectiveRisk}`,
            metadata: { userId, orderResult, sizing, evalRes },
          });

          logs.push(`ENTRY ${activeSymbol}: ${signal} ${sizing.quantity} @ ${filledPrice}`);
          actionsCount++;
        } else {
          logs.push(`⚠️ ENTRY REJECTED ${activeSymbol}: ${orderResult.message}`);
        }
      } else {
        const statusNote = evalRes.pendingSetup
          ? `Waiting @ ${evalRes.pendingSetup.triggerPrice}`
          : (evalRes.blockReason || 'Scanning');
        logs.push(`[${activeSymbol}] Price: ${currentPrice} | ${statusNote}`);
      }
    } catch (symErr: any) {
      logs.push(`[${activeSymbol}] Scan error: ${symErr.message}`);
    }
  }

  return { success: true, count: actionsCount, logs };
}

export async function runTradingEngineCycle(targetUserId?: string) {
  if (targetUserId && targetUserId !== 'ADMIN') {
    return await runSingleUserTradingCycle(targetUserId);
  }

  // Cron sweep: find all unique active user strategies recorded in system_logs
  const supabase = getAdminSupabase();
  const aggregatedLogs: string[] = [];
  let totalCount = 0;

  try {
    const { data: stratLogs } = await supabase
      .from('system_logs')
      .select('source, metadata, timestamp')
      .like('source', 'USER_STRATEGY_%')
      .order('timestamp', { ascending: false })
      .limit(100);

    const latestByUser = new Map<string, any>();
    for (const row of stratLogs || []) {
      const uid = String(row.source).replace('USER_STRATEGY_', '');
      if (!latestByUser.has(uid) && row.metadata) {
        latestByUser.set(uid, row.metadata);
      }
    }

    for (const [uid, meta] of Array.from(latestByUser.entries())) {
      if (meta?.is_active) {
        const res = await runSingleUserTradingCycle(uid);
        totalCount += res.count || 0;
        aggregatedLogs.push(...(res.logs || []));
      }
    }

    if (latestByUser.size === 0) {
      aggregatedLogs.push('Cron cycle idle: No active user strategies configured.');
    }

    return { success: true, count: totalCount, logs: aggregatedLogs };
  } catch (err: any) {
    return { success: false, count: 0, error: err.message, logs: [`Cron error: ${err.message}`] };
  }
}
