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
  walletBalance: 300000, // ₹3,00,000 default ₹1–5L Indian desk balance
  maxDailyLossPct: 1.5, // Max 1.5% overall loss per day
  perTradeRiskPct: 0.5, // 0.5% risk per trade
  maxOpenTrades: 3,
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
 * per-trade risk percentage, and exact stop-loss distance for Indian NSE Equities & F&O.
 */
export function calculateDynamicPositionSize(
  walletBalance: number,
  perTradeRiskPct: number,
  slPoints: number,
  symbol: string,
  broker: BrokerType
): { quantity: number; riskAmount: number; effectiveRisk: number } {
  const sym = symbol.toUpperCase();
  const safeSlPoints = Math.max(0.05, Math.abs(slPoints));
  const riskAmount = Math.max(1, walletBalance * (perTradeRiskPct / 100));

  const rawQuantity = riskAmount / safeSlPoints;
  let finalQuantity = Math.max(1, Math.floor(rawQuantity));

  if (sym.includes('NIFTY') && !sym.includes('BANK') && !sym.includes('FIN') && !sym.includes('MID')) {
    const lotSize = 75;
    finalQuantity = Math.max(1, Math.floor(rawQuantity / lotSize)) * lotSize;
  } else if (sym.includes('BANKNIFTY')) {
    const lotSize = 30;
    finalQuantity = Math.max(1, Math.floor(rawQuantity / lotSize)) * lotSize;
  } else if (sym.includes('FINNIFTY')) {
    const lotSize = 65;
    finalQuantity = Math.max(1, Math.floor(rawQuantity / lotSize)) * lotSize;
  } else if (sym.includes('MIDCPNIFTY')) {
    const lotSize = 120;
    finalQuantity = Math.max(1, Math.floor(rawQuantity / lotSize)) * lotSize;
  }

  const effectiveRisk = finalQuantity * safeSlPoints;
  void broker;

  return {
    quantity: finalQuantity,
    riskAmount: Number(riskAmount.toFixed(2)),
    effectiveRisk: Number(effectiveRisk.toFixed(2)),
  };
}

/**
 * Smart Balance-Aware MIS Leverage Calculator (capped strictly for Indian NSE ₹1–5L accounts)
 */
export function calculateSmartLeverage(
  walletBalance: number,
  entryPrice: number,
  stopLossPrice: number,
  broker: BrokerType,
  symbol: string
): { leverage: number; reason: string } {
  const safeEntry = Math.max(1, Math.abs(entryPrice));
  const slDist = Math.max(0.05, Math.abs(entryPrice - stopLossPrice));
  const slPct = (slDist / safeEntry) * 100;

  const maxSafeFromSL = Math.max(1, Math.floor(100 / (Math.max(0.25, slPct) * 3.5)));
  const balanceCap = walletBalance < 150000 ? 2 : 3;
  const brokerMax = 3; // SEBI MIS intraday margin ceiling compliance
  void broker;
  void symbol;

  const finalLeverage = Math.max(1, Math.min(brokerMax, maxSafeFromSL, balanceCap));
  const reason = `Smart NSE Leverage: ${finalLeverage}x (SL: ${slPct.toFixed(2)}% | Capital: ₹${Math.round(walletBalance).toLocaleString('en-IN')})`;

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
