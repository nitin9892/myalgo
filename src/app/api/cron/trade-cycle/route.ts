import { NextResponse } from 'next/server';
import { runTradingEngineCycle } from '@/lib/strategy/executor';
import { requireAuthorizedUser } from '@/lib/auth/requestAuth';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const authHeader = request.headers.get('authorization');
  const secretParam = searchParams.get('key');
  const expectedSecret = process.env.CRON_SECRET;

  const isCronAuthorized = Boolean(
    expectedSecret && (secretParam === expectedSecret || authHeader === `Bearer ${expectedSecret}`)
  );

  if (isCronAuthorized) {
    const result = await runTradingEngineCycle();
    return NextResponse.json({
      status: 'CYCLE_COMPLETED',
      timestamp: new Date().toISOString(),
      result,
    });
  }

  // User-initiated execution from dashboard
  const userAuth = await requireAuthorizedUser(request);
  if (!userAuth.authorized) {
    return NextResponse.json({ error: 'Unauthorized: Valid access code or CRON_SECRET required' }, { status: 401 });
  }

  const result = await runTradingEngineCycle(userAuth.userId);
  return NextResponse.json({
    status: 'CYCLE_COMPLETED',
    userId: userAuth.userId,
    timestamp: new Date().toISOString(),
    result,
  });
}
