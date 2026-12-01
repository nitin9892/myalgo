import { NextResponse } from 'next/server';
import { getAdminSupabase } from '@/lib/supabase';
import { getAdminAuthFromRequest } from '@/lib/auth/admin';
import { requireAuthorizedUser } from '@/lib/auth/requestAuth';

export const dynamic = 'force-dynamic';

const INTERNAL_LOG_SOURCES = ['ACCESS_TOKEN', 'RISK_CONFIG', 'COMMISSION_SETTLEMENT', 'COMMISSION_SETTINGS'];

export async function GET(request: Request) {
  try {
    const auth = await requireAuthorizedUser(request);
    if (!auth.authorized) {
      return NextResponse.json({ success: false, message: 'Unauthorized: Valid access code required' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const level = searchParams.get('level');
    const source = searchParams.get('source');
    const limit = Math.min(200, Math.max(1, parseInt(searchParams.get('limit') || '50', 10)));

    // Never expose internal token/state storage records to non-admin users
    if (!auth.isAdmin && source && (INTERNAL_LOG_SOURCES.includes(source) || source.startsWith('FT_STATE_') || source.startsWith('USER_BROKER_') || source.startsWith('RISK_CONFIG_'))) {
      return NextResponse.json({ success: true, logs: [] });
    }

    const supabase = getAdminSupabase();
    let query = supabase
      .from('system_logs')
      .select('*')
      .order('timestamp', { ascending: false })
      .limit(limit * 2);

    if (level && level !== 'ALL') {
      query = query.eq('level', level);
    }
    if (source && source !== 'ALL') {
      query = query.eq('source', source);
    }

    const { data, error } = await query;

    if (error) {
      return NextResponse.json({ success: false, message: error.message }, { status: 500 });
    }

    // Filter out internal system persistence rows and scope user-tagged rows
    const visibleLogs = (data || []).filter((row: any) => {
      const src = String(row.source || '');
      if (INTERNAL_LOG_SOURCES.includes(src) || src.startsWith('FT_STATE_') || src.startsWith('USER_BROKER_') || src.startsWith('RISK_CONFIG_') || src.startsWith('USER_STRATEGY_')) {
        return false;
      }
      if (!auth.isAdmin && row.metadata?.userId && row.metadata.userId !== auth.userId) {
        return false;
      }
      return true;
    }).slice(0, limit);

    return NextResponse.json({
      success: true,
      logs: visibleLogs,
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, message: err.message }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const adminAuth = getAdminAuthFromRequest(request);
    if (!adminAuth.authorized) {
      return NextResponse.json({ success: false, message: 'Unauthorized: Only admin can clear system logs' }, { status: 401 });
    }

    const supabase = getAdminSupabase();
    // Only clear non-internal runtime logs (preserve ACCESS_TOKEN, COMMISSION_SETTINGS, FT_STATE, USER_BROKER, RISK_CONFIG)
    const { error } = await supabase
      .from('system_logs')
      .delete()
      .in('level', ['INFO', 'WARN', 'ERROR', 'TRADE_SIGNAL'])
      .not('source', 'in', '("ACCESS_TOKEN","RISK_CONFIG","COMMISSION_SETTLEMENT","COMMISSION_SETTINGS")')
      .not('source', 'like', 'FT_STATE_%')
      .not('source', 'like', 'USER_BROKER_%')
      .not('source', 'like', 'RISK_CONFIG_%')
      .not('source', 'like', 'USER_STRATEGY_%');

    if (error) {
      return NextResponse.json({ success: false, message: error.message }, { status: 500 });
    }

    return NextResponse.json({ success: true, message: 'Operational logs cleared while preserving system state.' });
  } catch (err: any) {
    return NextResponse.json({ success: false, message: err.message }, { status: 500 });
  }
}
