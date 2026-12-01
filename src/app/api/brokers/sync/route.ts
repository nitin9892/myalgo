import { NextResponse } from 'next/server';
import { getBrokerAdapter } from '@/lib/brokers';
import { BrokerType } from '@/lib/brokers/types';
import { saveRiskConfiguration } from '@/lib/risk/engine';
import {
  requireAuthorizedUser,
  isBrokerAllowedForUser,
} from '@/lib/auth/requestAuth';
import {
  loadUserBrokerCredsAsync,
  saveUserBrokerCredsAsync,
  loadUserBrokerStatusAsync,
  saveUserBrokerStatusAsync,
  maskBrokerCredsMap,
  resolveUnmaskedCredentials,
} from '@/lib/brokers/store';

export const dynamic = 'force-dynamic';

async function detectServerPublicIp(): Promise<string | null> {
  try {
    const res = await fetch('https://api.ipify.org?format=json', {
      signal: AbortSignal.timeout(2000),
    });
    if (res.ok) {
      const data = await res.json();
      if (data && data.ip) return data.ip;
    }
  } catch {}
  return null;
}

export async function GET(request: Request) {
  try {
    const auth = await requireAuthorizedUser(request);
    if (!auth.authorized) {
      return NextResponse.json({ success: false, message: auth.error || 'Unauthorized' }, { status: 401 });
    }

    const userStatus = await loadUserBrokerStatusAsync(auth.userId);
    const userCreds = await loadUserBrokerCredsAsync(auth.userId);
    const serverIp = await detectServerPublicIp();

    const filteredStatus: Record<string, any> = {};
    const filteredCreds: Record<string, any> = {};

    for (const [broker, st] of Object.entries(userStatus)) {
      if (isBrokerAllowedForUser(auth, broker)) {
        filteredStatus[broker] = st;
      }
    }
    for (const [broker, cr] of Object.entries(userCreds)) {
      if (isBrokerAllowedForUser(auth, broker)) {
        filteredCreds[broker] = cr;
      }
    }

    return NextResponse.json({
      success: true,
      userId: auth.userId,
      status: filteredStatus,
      credentials: maskBrokerCredsMap(filteredCreds),
      serverIp: serverIp || 'Unavailable',
    });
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

    const { broker, credentials } = body;
    if (!broker || !credentials) {
      return NextResponse.json(
        { success: false, message: 'Broker ID and credentials are required for sync' },
        { status: 400 }
      );
    }

    if (!isBrokerAllowedForUser(auth, broker)) {
      return NextResponse.json(
        { success: false, message: `Forbidden: Your access code does not permit ${broker}.` },
        { status: 403 }
      );
    }

    const userCreds = await loadUserBrokerCredsAsync(auth.userId);
    const userStatus = await loadUserBrokerStatusAsync(auth.userId);

    // Resolve masked credential placeholders against stored unmasked values
    const effectiveCreds = resolveUnmaskedCredentials(credentials, userCreds[broker]);

    const adapter = getBrokerAdapter(broker as BrokerType, effectiveCreds);
    const result = await adapter.testConnection();

    let detectedIp: string | null = null;
    if (!result.success && result.message) {
      const match = result.message.match(/\[\s*([0-9a-fA-F:.]+)\s*\]/);
      if (match) detectedIp = match[1];
    }
    if (!detectedIp) {
      detectedIp = await detectServerPublicIp();
    }

    if (result.success) {
      const credsToSave = {
        ...effectiveCreds,
        ...(result.detectedBaseUrl ? { detectedBaseUrl: result.detectedBaseUrl } : {}),
      };
      userCreds[broker] = credsToSave;
      await saveUserBrokerCredsAsync(auth.userId, userCreds);

      userStatus[broker] = {
        success: true,
        message: result.message,
        balance: result.balance,
        currency: result.currency || 'INR',
        balanceDisplay: result.balanceDisplay,
        accountStatus: 'CONNECTED',
        lastSynced: new Date().toISOString(),
      };
      await saveUserBrokerStatusAsync(auth.userId, userStatus);

      if (typeof result.balance === 'number' && result.balance > 0) {
        try {
          await saveRiskConfiguration({
            walletBalance: Number(result.balance.toFixed(2)),
            autoSyncWallet: true,
          }, auth.userId);
        } catch {}
      }
    } else {
      userStatus[broker] = {
        success: false,
        message: result.message,
        accountStatus: 'DISCONNECTED',
        lastSynced: new Date().toISOString(),
      };
      await saveUserBrokerStatusAsync(auth.userId, userStatus);
    }

    return NextResponse.json({
      success: result.success,
      message: result.message,
      balance: result.balance,
      currency: result.currency || 'INR',
      balanceDisplay: result.balanceDisplay,
      syncedAt: new Date().toISOString(),
      detectedIp: detectedIp || 'Unavailable',
      userId: auth.userId,
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, message: err.message || 'Failed to sync broker balance' },
      { status: 500 }
    );
  }
}

export async function DELETE(request: Request) {
  try {
    const auth = await requireAuthorizedUser(request);
    if (!auth.authorized) {
      return NextResponse.json({ success: false, message: auth.error || 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const broker = searchParams.get('broker');

    if (!broker) {
      return NextResponse.json({ success: false, message: 'Broker ID required' }, { status: 400 });
    }

    const userCreds = await loadUserBrokerCredsAsync(auth.userId);
    const userStatus = await loadUserBrokerStatusAsync(auth.userId);

    delete userCreds[broker];
    delete userStatus[broker];

    await saveUserBrokerCredsAsync(auth.userId, userCreds);
    await saveUserBrokerStatusAsync(auth.userId, userStatus);

    return NextResponse.json({
      success: true,
      message: `Broker ${broker} disconnected for ${auth.userId}`,
      userId: auth.userId,
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, message: err.message }, { status: 500 });
  }
}
