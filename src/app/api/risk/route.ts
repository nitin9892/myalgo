import { NextResponse } from 'next/server';
import {
  getRiskConfiguration,
  saveRiskConfiguration,
  evaluateDailyLossAndKillSwitch,
  emergencyCloseAllPositions,
} from '@/lib/risk/engine';
import { requireAuthorizedUser } from '@/lib/auth/requestAuth';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const auth = await requireAuthorizedUser(request);
    if (!auth.authorized) {
      return NextResponse.json({ success: false, error: auth.error || 'Unauthorized' }, { status: 401 });
    }

    const config = await getRiskConfiguration(auth.userId);
    const evaluation = await evaluateDailyLossAndKillSwitch(
      config.walletBalance,
      config.maxDailyLossPct,
      auth.userId
    );

    return NextResponse.json({
      config,
      userId: auth.userId,
      todayNetPnl: evaluation.todayNetPnl,
      maxAllowedDailyLoss: evaluation.maxAllowedLoss,
      isKillSwitchActive: config.killSwitchActive || evaluation.killSwitchTriggered,
      killSwitchReason: config.killSwitchReason,
      cycleStartTime: evaluation.cycleStartTime,
      cycleResetTimeIST: '01:00 AM IST',
    });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const auth = await requireAuthorizedUser(request, body);
    if (!auth.authorized) {
      return NextResponse.json({ success: false, error: auth.error || 'Unauthorized' }, { status: 401 });
    }

    const {
      walletBalance,
      maxDailyLossPct,
      perTradeRiskPct,
      maxOpenTrades,
      killSwitchActive,
      triggerEmergencyKill,
      resetKillSwitch,
    } = body;

    if (triggerEmergencyKill) {
      await emergencyCloseAllPositions('MANUAL_USER_KILL_SWITCH', auth.userId);
      const updated = await saveRiskConfiguration({
        killSwitchActive: true,
        killSwitchReason: 'Manual emergency kill switch triggered by user',
      }, auth.userId);
      return NextResponse.json({ success: true, config: updated, message: 'Kill Switch Triggered! Your open positions were closed.' });
    }

    if (resetKillSwitch) {
      const updated = await saveRiskConfiguration({
        killSwitchActive: false,
        killSwitchReason: null,
      }, auth.userId);
      return NextResponse.json({ success: true, config: updated, message: 'Kill Switch Disarmed and Reset.' });
    }

    const updates: any = {};
    if (typeof walletBalance === 'number' && !isNaN(walletBalance) && walletBalance >= 0) {
      updates.walletBalance = walletBalance;
    }
    if (typeof maxDailyLossPct === 'number' && !isNaN(maxDailyLossPct) && maxDailyLossPct > 0 && maxDailyLossPct <= 100) {
      updates.maxDailyLossPct = maxDailyLossPct;
    }
    if (typeof perTradeRiskPct === 'number' && !isNaN(perTradeRiskPct) && perTradeRiskPct > 0 && perTradeRiskPct <= 25) {
      updates.perTradeRiskPct = perTradeRiskPct;
    }
    if (typeof maxOpenTrades === 'number' && !isNaN(maxOpenTrades) && maxOpenTrades >= 1 && maxOpenTrades <= 20) {
      updates.maxOpenTrades = maxOpenTrades;
    }
    if (typeof killSwitchActive === 'boolean') updates.killSwitchActive = killSwitchActive;

    const saved = await saveRiskConfiguration(updates, auth.userId);
    return NextResponse.json({ success: true, userId: auth.userId, config: saved });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
