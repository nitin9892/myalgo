import { NextResponse } from 'next/server';
import { getBrokerAdapter } from '@/lib/brokers';
import { BrokerType } from '@/lib/brokers/types';
import { requireAuthorizedUser, isBrokerAllowedForUser } from '@/lib/auth/requestAuth';
import { loadUserBrokerCredsAsync, resolveUnmaskedCredentials } from '@/lib/brokers/store';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const auth = await requireAuthorizedUser(request, body);
    if (!auth.authorized) {
      return NextResponse.json({ success: false, message: auth.error || 'Unauthorized' }, { status: 401 });
    }

    const { broker, credentials } = body;
    if (!broker) {
      return NextResponse.json({ success: false, message: 'Broker ID required' }, { status: 400 });
    }

    if (!isBrokerAllowedForUser(auth, broker)) {
      return NextResponse.json({ success: false, message: `Forbidden: ${broker} is not enabled for your access code.` }, { status: 403 });
    }

    const saved = await loadUserBrokerCredsAsync(auth.userId);
    const effectiveCreds = resolveUnmaskedCredentials(credentials, saved[broker]);

    const adapter = getBrokerAdapter(broker as BrokerType, effectiveCreds);
    const result = await adapter.testConnection();
    return NextResponse.json(result);
  } catch (err: any) {
    return NextResponse.json({ success: false, message: err.message }, { status: 500 });
  }
}
