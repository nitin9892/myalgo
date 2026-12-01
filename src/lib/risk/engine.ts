import { getAdminSupabase } from '../supabase';
import { BrokerType, OrderRequest } from '../brokers/types';
import { getBrokerAdapter } from '../brokers';
import { cleanUserId, loadUserBrokerCredsAsync } from '../brokers/store';

export interface RiskSettings {
  walletBalance: number;
  maxDailyLossPct: number;    // e.g. 15.0 = 15% max loss in a single day
  perTradeRiskPct: number;     // e.g. 5.0 = 5% risk per trade
  maxOpenTrades: number;       // e.g. 2
  killSwitchActive: boolean;   // emergency circuit breaker
  killSwitchReason: string | null;
  autoSyncWallet: boolean;
  lastKillSwitchTriggerTime?: string | null;
}

export const DEFAULT_RISK_SETTINGS: RiskSettings = {
  walletBalance: 100000, // ₹1,00,000 default balance
  maxDailyLossPct: 15.0, // Max 15% overall loss per day
  perTradeRiskPct: 5.0,  // 5% risk per trade
  maxOpenTrades: 2,
  killSwitchActive: false,
  killSwitchReason: null,
  autoSyncWallet: true,
  lastKillSwitchTriggerTime: null,
};

// User-partitioned runtime cache for serverless/process isolation
const runtimeRiskMap = new Map<string, RiskSettings>();

function getRiskSourceKey(userId?: string): string {
  const cid = cleanUserId(userId);
  return cid === 'ADMIN' ? 'RISK_CONFIG' : `RISK_CONFIG_${cid}`;
}

/**
 * Calculates the start of the current trading cycle anchored at 01:00 AM IST (UTC+5:30).
 */
export function getISTCycleStartTime(resetHourIST: number = 1): Date {
  const now = new Date();
  const istOffsetMs = 5.5 * 60 * 60 * 1000;
  const istDate = new Date(now.getTime() + istOffsetMs);

  const cycleStartIST = new Date(istDate);
  cycleStartIST.setUTCHours(resetHourIST, 0, 0, 0);

  if (istDate.getUTCHours() < resetHourIST) {
    cycleStartIST.setUTCDate(cycleStartIST.getUTCDate() - 1);
  }

  return new Date(cycleStartIST.getTime() - istOffsetMs);
}

export function getISTCycleInfo() {
  const cycleStart = getISTCycleStartTime(1);
  const nextReset = new Date(cycleStart.getTime() + 24 * 60 * 60 * 1000);
  return {
    cycleStartUtc: cycleStart.toISOString(),
    nextResetUtc: nextReset.toISOString(),
    cycleResetTimeIST: '01:00 AM IST',
    description: 'Trading cycle runs from 01:00 AM IST to 01:00 AM IST next day',
  };
}

/**
 * Calculates dynamic position size / lot size based on account balance,
 * per-trade risk percentage, and exact stop-loss distance across Crypto, Indian F&O, Equities & Forex.
 */
export function calculateDynamicPositionSize(
  walletBalance: number,
  perTradeRiskPct: number,
  slPoints: number,
  symbol: string,
  broker: BrokerType
): { quantity: number; riskAmount: number; effectiveRisk: number } {
  const sym = symbol.toUpperCase();
  const isForex = broker === 'METATRADER' && !sym.includes('NAS') && !sym.includes('US30') && !sym.includes('XAU');
  const minSlClamp = isForex ? 0.0001 : 0.01;
  const safeSlPoints = Math.max(minSlClamp, Math.abs(slPoints));
  const riskAmount = Math.max(1, walletBalance * (perTradeRiskPct / 100));

  let rawQuantity = riskAmount / safeSlPoints;
  let finalQuantity = Math.max(1, Math.floor(rawQuantity));

  if (broker === 'DHAN') {
    if (sym.includes('NIFTY') && !sym.includes('BANK')) {
      const lotSize = 75;
      const lots = Math.max(1, Math.floor(rawQuantity / lotSize));
      finalQuantity = lots * lotSize;
    } else if (sym.includes('BANKNIFTY')) {
      const lotSize = 30;
      const lots = Math.max(1, Math.floor(rawQuantity / lotSize));
      finalQuantity = lots * lotSize;
    } else {
      finalQuantity = Math.max(1, Math.floor(rawQuantity));
    }
  } else if (broker === 'DELTA' || sym.includes('BTC') || sym.includes('ETH') || sym.includes('SOL') || sym.includes('XRP')) {
    // Delta India crypto contracts: allow fractional precision where small accounts apply, or min 0.001
    finalQuantity = rawQuantity >= 1 ? Math.floor(rawQuantity) : Math.max(0.001, Number(rawQuantity.toFixed(3)));
  } else if (broker === 'METATRADER') {
    // 1 standard FX lot = 100,000 units ($10/pip) -> micro lot step 0.01
    const unitPerLot = sym.includes('XAU') ? 100 : (sym.includes('US30') || sym.includes('NAS') ? 1 : 100000);
    const lotVolume = Math.max(0.01, Math.round((riskAmount / (safeSlPoints * unitPerLot)) * 100) / 100);
    finalQuantity = Math.min(10.0, lotVolume);
  }

  const effectiveRisk = finalQuantity * safeSlPoints;

  return {
    quantity: finalQuantity,
    riskAmount: Number(riskAmount.toFixed(2)),
    effectiveRisk: Number(effectiveRisk.toFixed(2)),
  };
}

/**
 * Smart Balance-Aware Leverage Calculator
 */
export function calculateSmartLeverage(
  walletBalance: number,
  entryPrice: number,
  stopLossPrice: number,
  broker: BrokerType,
  symbol: string
): { leverage: number; reason: string } {
  const safeEntry = Math.max(0.0001, Math.abs(entryPrice));
  const slDist = Math.max(0.00001, Math.abs(entryPrice - stopLossPrice));
  const slPct = (slDist / safeEntry) * 100;

  // Liquidation distance protection: ensure liquidation is >= 3.5x beyond SL
  const maxSafeFromSL = Math.max(2, Math.floor(100 / (Math.max(0.15, slPct) * 3.5)));

  let balanceCap = 25;
  if (walletBalance < 25000) {
    balanceCap = 10;
  } else if (walletBalance < 100000) {
    balanceCap = 20;
  } else {
    balanceCap = 50;
  }

  let brokerMax = 50;
  const sym = symbol.toUpperCase();
  if (broker === 'DELTA') {
    brokerMax = (sym.includes('BTC') || sym.includes('ETH')) ? 100 : 50;
  } else if (broker === 'DHAN') {
    brokerMax = 5;
  } else if (broker === 'METATRADER') {
    brokerMax = 30;
  }

  const finalLeverage = Math.max(1, Math.min(brokerMax, maxSafeFromSL, balanceCap));
  const reason = `Smart Leverage: ${finalLeverage}x (SL: ${slPct.toFixed(2)}% | Balance: ₹${Math.round(walletBalance).toLocaleString('en-IN')})`;

  return { leverage: finalLeverage, reason };
}

/**
 * Fetch user-isolated risk settings from Supabase or runtime cache
 */
export async function getRiskConfiguration(userId?: string): Promise<RiskSettings> {
  const sourceKey = getRiskSourceKey(userId);
  const cached = runtimeRiskMap.get(sourceKey) || { ...DEFAULT_RISK_SETTINGS };

  try {
    const supabase = getAdminSupabase();
    const { data } = await supabase
      .from('system_logs')
      .select('metadata')
      .eq('source', sourceKey)
      .order('timestamp', { ascending: false })
      .limit(1);

    if (data && data.length > 0 && data[0].metadata) {
      const merged = { ...DEFAULT_RISK_SETTINGS, ...data[0].metadata };
      runtimeRiskMap.set(sourceKey, merged);
      return merged;
    }
  } catch (err) {
    console.error('Error fetching risk configuration from DB:', err);
  }
  return cached;
}

/**
 * Save user-isolated risk settings to Supabase and runtime cache
 */
export async function saveRiskConfiguration(settings: Partial<RiskSettings>, userId?: string): Promise<RiskSettings> {
  const sourceKey = getRiskSourceKey(userId);
  const current = await getRiskConfiguration(userId);
  const updated: RiskSettings = { ...current, ...settings };

  if (settings.killSwitchActive === true && !updated.lastKillSwitchTriggerTime) {
    updated.lastKillSwitchTriggerTime = new Date().toISOString();
  } else if (settings.killSwitchActive === false) {
    updated.lastKillSwitchTriggerTime = null;
  }

  runtimeRiskMap.set(sourceKey, updated);

  try {
    const supabase = getAdminSupabase();
    await supabase.from('system_logs').insert({
      level: updated.killSwitchActive ? 'ERROR' : 'INFO',
      source: sourceKey,
      message: updated.killSwitchActive
        ? `[${cleanUserId(userId)}] 🚨 KILL SWITCH ACTIVATED: ${updated.killSwitchReason || 'Emergency circuit breaker tripped'}`
        : `[${cleanUserId(userId)}] Risk configuration updated: Max Daily Loss: ${updated.maxDailyLossPct}%, Risk/Trade: ${updated.perTradeRiskPct}%`,
      metadata: { ...updated, userId: cleanUserId(userId) },
    });
  } catch (err) {
    console.error('Error saving risk config to Supabase:', err);
  }

  return updated;
}

/**
 * Checks user's cumulative P&L since 01:00 AM IST and automatically trips/resets Kill Switch.
 */
export async function evaluateDailyLossAndKillSwitch(
  walletBalance: number,
  maxDailyLossPct: number,
  userId?: string
): Promise<{ killSwitchTriggered: boolean; todayNetPnl: number; maxAllowedLoss: number; cycleStartTime: string }> {
  const cleanId = cleanUserId(userId);
  const cycleStart = getISTCycleStartTime(1);
  const supabase = getAdminSupabase();
  const maxAllowedLoss = walletBalance * (maxDailyLossPct / 100);
  const currentConfig = await getRiskConfiguration(cleanId);

  if (currentConfig.killSwitchActive) {
    const isDailyLossReason = currentConfig.killSwitchReason?.toLowerCase().includes('daily loss');
    const triggerTime = currentConfig.lastKillSwitchTriggerTime
      ? new Date(currentConfig.lastKillSwitchTriggerTime).getTime()
      : 0;

    if (isDailyLossReason && triggerTime > 0 && triggerTime < cycleStart.getTime()) {
      await saveRiskConfiguration({
        killSwitchActive: false,
        killSwitchReason: null,
      }, cleanId);

      try {
        await supabase.from('system_logs').insert({
          level: 'INFO',
          source: 'CYCLE_RESET',
          message: `[${cleanId}] 🔄 01:00 AM IST Daily Reset: Daily loss circuit breaker disarmed for new cycle.`,
          metadata: { userId: cleanId, cycleStartTime: cycleStart.toISOString() },
        });
      } catch {}
    } else {
      return {
        killSwitchTriggered: true,
        todayNetPnl: 0,
        maxAllowedLoss,
        cycleStartTime: cycleStart.toISOString(),
      };
    }
  }

  let todayNetPnl = 0;

  try {
    const { data: cycleTrades } = await supabase
      .from('trades')
      .select('pnl, notes, exit_time, entry_time')
      .or(`entry_time.gte.${cycleStart.toISOString()},exit_time.gte.${cycleStart.toISOString()}`);

    if (cycleTrades) {
      for (const t of cycleTrades) {
        if (cleanId !== 'ADMIN') {
          const notes = String(t.notes || '');
          if (!notes.includes(`[UID:${cleanId}]`)) continue;
        }
        todayNetPnl += Number(t.pnl || 0);
      }
    }
  } catch (err) {
    console.error('Failed to compute daily P&L for 01:00 AM IST cycle:', err);
  }

  if (todayNetPnl < 0 && Math.abs(todayNetPnl) >= maxAllowedLoss) {
    await saveRiskConfiguration({
      killSwitchActive: true,
      killSwitchReason: `Daily loss limit of -₹${maxAllowedLoss.toLocaleString('en-IN')} (${maxDailyLossPct}%) breached. Realized Loss: -₹${Math.abs(todayNetPnl).toLocaleString('en-IN')}`,
      lastKillSwitchTriggerTime: new Date().toISOString(),
    }, cleanId);

    await emergencyCloseAllPositions(`KILL_SWITCH_DAILY_LOSS_LIMIT (${maxDailyLossPct}%)`, cleanId);

    return { killSwitchTriggered: true, todayNetPnl, maxAllowedLoss, cycleStartTime: cycleStart.toISOString() };
  }

  return { killSwitchTriggered: false, todayNetPnl, maxAllowedLoss, cycleStartTime: cycleStart.toISOString() };
}

/**
 * Emergency function: Places closing orders for open positions belonging to userId and closes DB trades
 */
export async function emergencyCloseAllPositions(reason: string, userId?: string) {
  const cleanId = cleanUserId(userId);
  try {
    const supabase = getAdminSupabase();
    const { data: openTrades } = await supabase
      .from('trades')
      .select('*')
      .eq('status', 'OPEN');

    if (!openTrades || openTrades.length === 0) return { closedCount: 0 };

    const scopedTrades = cleanId === 'ADMIN'
      ? openTrades
      : openTrades.filter((t: any) => String(t.notes || '').includes(`[UID:${cleanId}]`));

    if (scopedTrades.length === 0) return { closedCount: 0 };

    const userCreds = cleanId !== 'ADMIN' ? await loadUserBrokerCredsAsync(cleanId) : {};
    let closedCount = 0;

    for (const trade of scopedTrades) {
      let closePrice = Number(trade.entry_price || 0);

      // Attempt live broker exit order when not a paper trade
      if (!trade.paper_trade && trade.broker_name && userCreds[trade.broker_name]) {
        try {
          const adapter = getBrokerAdapter(trade.broker_name as BrokerType, userCreds[trade.broker_name]);
          const reverseSide = String(trade.side).toUpperCase() === 'BUY' ? 'SELL' : 'BUY';
          const req: OrderRequest = {
            symbol: trade.symbol,
            side: reverseSide as 'BUY' | 'SELL',
            quantity: Number(trade.quantity) || 1,
            orderType: 'MARKET',
            paperTrade: false,
          };
          const res = await adapter.placeOrder(req);
          if (res.success && res.price > 0) {
            closePrice = res.price;
          }
        } catch (brokerErr: any) {
          console.warn(`Broker emergency exit failed for trade ${trade.id}:`, brokerErr.message);
        }
      }

      const entryPx = Number(trade.entry_price || 0);
      const qty = Number(trade.quantity || 1);
      const isBuy = String(trade.side).toUpperCase() === 'BUY';
      const pnl = entryPx > 0 && closePrice > 0 ? (isBuy ? (closePrice - entryPx) * qty : (entryPx - closePrice) * qty) : 0;
      const pnlPct = entryPx > 0 && qty > 0 ? (pnl / (entryPx * qty)) * 100 : 0;

      await supabase
        .from('trades')
        .update({
          status: 'CLOSED',
          exit_price: closePrice,
          exit_time: new Date().toISOString(),
          pnl: Number(pnl.toFixed(2)),
          pnl_percentage: Number(pnlPct.toFixed(2)),
          notes: `${trade.notes || ''} | Emergency closed via ${reason}`,
        })
        .eq('id', trade.id);

      closedCount++;
    }

    await supabase.from('system_logs').insert({
      level: 'ERROR',
      source: 'KILL_SWITCH',
      message: `[${cleanId}] 🚨 KILL SWITCH EXECUTED: Force closed ${closedCount} open position(s). Reason: ${reason}`,
      metadata: { userId: cleanId, closedCount, reason },
    });

    return { closedCount };
  } catch (err) {
    console.error('Emergency close failed:', err);
    return { closedCount: 0 };
  }
}
