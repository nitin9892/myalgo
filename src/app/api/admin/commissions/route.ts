import { NextResponse } from 'next/server';
import { getAdminAuthFromRequest } from '@/lib/auth/admin';
import { 
  getAllUserCommissionReports, 
  updateUserCommission, 
  loadCommissionSettingsAsync, 
  saveCommissionSettings 
} from '@/lib/commissions/store';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const auth = getAdminAuthFromRequest(request);
    if (!auth.authorized) {
      return NextResponse.json({ success: false, message: 'Unauthorized admin access' }, { status: 401 });
    }

    const data = await getAllUserCommissionReports();
    return NextResponse.json({ success: true, ...data });
  } catch (err: any) {
    return NextResponse.json({ success: false, message: err.message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const auth = getAdminAuthFromRequest(request);
    if (!auth.authorized) {
      return NextResponse.json({ success: false, message: 'Unauthorized admin access' }, { status: 401 });
    }

    const body = await request.json();
    const action = body.action || 'UPDATE_COMMISSION';

    if (action === 'UPDATE_DEFAULT_RATE') {
      const rate = Number(body.defaultRate);
      if (isNaN(rate) || rate < 0 || rate > 100) {
        return NextResponse.json({ success: false, message: 'Invalid commission rate (must be 0-100)' }, { status: 400 });
      }
      const settings = await loadCommissionSettingsAsync();
      settings.defaultCommissionRate = rate;
      await saveCommissionSettings(settings);

      const data = await getAllUserCommissionReports();
      return NextResponse.json({ success: true, message: `Default commission rate updated to ${rate}%`, ...data });
    }

    if (action === 'SETTLE_USER_COMMISSION') {
      const { userId, settledAmount, notes } = body;
      if (!userId) {
        return NextResponse.json({ success: false, message: 'User ID is required' }, { status: 400 });
      }
      if (settledAmount !== undefined && (typeof settledAmount !== 'number' || isNaN(settledAmount) || settledAmount < 0)) {
        return NextResponse.json({ success: false, message: 'Settled amount must be a valid non-negative number' }, { status: 400 });
      }

      await updateUserCommission(userId, {
        markSettled: true,
        settledAmount: typeof settledAmount === 'number' ? settledAmount : undefined,
        settlementNotes: notes || 'Settled by Admin',
      });

      const data = await getAllUserCommissionReports();
      return NextResponse.json({ success: true, message: `Commission marked settled for ${userId}`, ...data });
    }

    if (action === 'UPDATE_USER_RATE') {
      const { userId, commissionRate } = body;
      const rate = Number(commissionRate);
      if (!userId || commissionRate === undefined || isNaN(rate) || rate < 0 || rate > 100) {
        return NextResponse.json({ success: false, message: 'User ID and valid commission rate (0-100) are required' }, { status: 400 });
      }

      await updateUserCommission(userId, {
        commissionRate: rate,
      });

      const data = await getAllUserCommissionReports();
      return NextResponse.json({ success: true, message: `Commission rate updated to ${rate}% for ${userId}`, ...data });
    }

    return NextResponse.json({ success: false, message: `Unknown action: ${action}` }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json({ success: false, message: err.message }, { status: 500 });
  }
}
