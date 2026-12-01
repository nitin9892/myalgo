import fs from 'fs';
import path from 'path';
import { getAdminSupabase } from '@/lib/supabase';
import { getSafeDataDir } from '@/lib/storage/dataDir';

export function cleanUserId(userId?: string): string {
  const raw = (userId || 'DEFAULT_TRADER').trim().toUpperCase();
  const cleaned = raw.replace(/[^A-Z0-9_-]/g, '_');
  return cleaned || 'DEFAULT_TRADER';
}

export function getBrokerCredsFilePath(cleanId: string): string {
  return path.join(getSafeDataDir(), `broker_creds_${cleanId}.json`);
}

export function getBrokerStatusFilePath(cleanId: string): string {
  return path.join(getSafeDataDir(), `broker_status_${cleanId}.json`);
}

const memoryCreds = new Map<string, Record<string, any>>();
const memoryStatus = new Map<string, Record<string, any>>();

export function loadUserBrokerCreds(cleanId: string): Record<string, any> {
  const id = cleanUserId(cleanId);
  if (memoryCreds.has(id)) return memoryCreds.get(id)!;

  const file = getBrokerCredsFilePath(id);
  try {
    if (fs.existsSync(file)) {
      const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
      memoryCreds.set(id, parsed);
      return parsed;
    }
  } catch {}
  return {};
}

export async function loadUserBrokerCredsAsync(cleanId: string): Promise<Record<string, any>> {
  const id = cleanUserId(cleanId);
  const local = loadUserBrokerCreds(id);
  try {
    const supabase = getAdminSupabase();
    const { data, error } = await supabase
      .from('system_logs')
      .select('metadata')
      .eq('source', `USER_BROKER_CREDS_${id}`)
      .order('timestamp', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (!error && data?.metadata && typeof data.metadata === 'object') {
      const merged = { ...local, ...data.metadata };
      memoryCreds.set(id, merged);
      try {
        fs.writeFileSync(getBrokerCredsFilePath(id), JSON.stringify(merged, null, 2), 'utf8');
      } catch {}
      return merged;
    }
  } catch {}
  return local;
}

export function saveUserBrokerCreds(cleanId: string, creds: Record<string, any>) {
  const id = cleanUserId(cleanId);
  memoryCreds.set(id, creds);
  const file = getBrokerCredsFilePath(id);
  try {
    fs.writeFileSync(file, JSON.stringify(creds, null, 2), 'utf8');
  } catch (err) {
    console.error(`Failed to save broker creds for ${id}:`, err);
  }
  try {
    const supabase = getAdminSupabase();
    void supabase.from('system_logs').insert({
      level: 'INFO',
      source: `USER_BROKER_CREDS_${id}`,
      message: `Updated Broker Credentials Snapshot for ${id}`,
      metadata: creds,
    });
  } catch {}
}

export async function saveUserBrokerCredsAsync(cleanId: string, creds: Record<string, any>) {
  const id = cleanUserId(cleanId);
  memoryCreds.set(id, creds);
  try {
    fs.writeFileSync(getBrokerCredsFilePath(id), JSON.stringify(creds, null, 2), 'utf8');
  } catch {}
  try {
    const supabase = getAdminSupabase();
    await supabase.from('system_logs').insert({
      level: 'INFO',
      source: `USER_BROKER_CREDS_${id}`,
      message: `Updated Broker Credentials Snapshot for ${id}`,
      metadata: creds,
    });
  } catch {}
}

export function loadUserBrokerStatus(cleanId: string): Record<string, any> {
  const id = cleanUserId(cleanId);
  if (memoryStatus.has(id)) return memoryStatus.get(id)!;

  const file = getBrokerStatusFilePath(id);
  try {
    if (fs.existsSync(file)) {
      const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
      memoryStatus.set(id, parsed);
      return parsed;
    }
  } catch {}
  return {};
}

export async function loadUserBrokerStatusAsync(cleanId: string): Promise<Record<string, any>> {
  const id = cleanUserId(cleanId);
  const local = loadUserBrokerStatus(id);
  try {
    const supabase = getAdminSupabase();
    const { data, error } = await supabase
      .from('system_logs')
      .select('metadata')
      .eq('source', `USER_BROKER_STATUS_${id}`)
      .order('timestamp', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (!error && data?.metadata && typeof data.metadata === 'object') {
      const merged = { ...local, ...data.metadata };
      memoryStatus.set(id, merged);
      try {
        fs.writeFileSync(getBrokerStatusFilePath(id), JSON.stringify(merged, null, 2), 'utf8');
      } catch {}
      return merged;
    }
  } catch {}
  return local;
}

export function saveUserBrokerStatus(cleanId: string, status: Record<string, any>) {
  const id = cleanUserId(cleanId);
  memoryStatus.set(id, status);
  const file = getBrokerStatusFilePath(id);
  try {
    fs.writeFileSync(file, JSON.stringify(status, null, 2), 'utf8');
  } catch (err) {
    console.error(`Failed to save broker status for ${id}:`, err);
  }
  try {
    const supabase = getAdminSupabase();
    void supabase.from('system_logs').insert({
      level: 'INFO',
      source: `USER_BROKER_STATUS_${id}`,
      message: `Updated Broker Connection Status for ${id}`,
      metadata: status,
    });
  } catch {}
}

export async function saveUserBrokerStatusAsync(cleanId: string, status: Record<string, any>) {
  const id = cleanUserId(cleanId);
  memoryStatus.set(id, status);
  try {
    fs.writeFileSync(getBrokerStatusFilePath(id), JSON.stringify(status, null, 2), 'utf8');
  } catch {}
  try {
    const supabase = getAdminSupabase();
    await supabase.from('system_logs').insert({
      level: 'INFO',
      source: `USER_BROKER_STATUS_${id}`,
      message: `Updated Broker Connection Status for ${id}`,
      metadata: status,
    });
  } catch {}
}

export function maskCredential(val?: string): string {
  if (!val) return '';
  if (val.length <= 6) return '******';
  return val.slice(0, 4) + '****' + val.slice(-4);
}

/**
 * Masks all sensitive credential fields (apiKey, apiSecret, clientId, accessToken, metaApiToken, metaApiAccountId, bridgeSecret)
 * while leaving non-secret config fields (e.g. detectedBaseUrl) untouched.
 */
export function maskBrokerCredsMap(userCreds: Record<string, any>): Record<string, Record<string, string>> {
  const maskedCreds: Record<string, Record<string, string>> = {};
  for (const [broker, creds] of Object.entries(userCreds || {})) {
    maskedCreds[broker] = {};
    if (creds && typeof creds === 'object') {
      for (const [k, v] of Object.entries(creds)) {
        const lower = k.toLowerCase();
        const isSecretField =
          lower.includes('secret') ||
          lower.includes('token') ||
          lower.includes('key') ||
          lower.includes('id');
        maskedCreds[broker][k] = isSecretField ? maskCredential(String(v || '')) : String(v || '');
      }
    }
  }
  return maskedCreds;
}

/**
 * Resolves real credentials when a client submits masked values (containing ****) or omits them.
 */
export function resolveUnmaskedCredentials(
  incomingCreds: Record<string, any> | undefined,
  savedCreds: Record<string, any> | undefined
): Record<string, any> {
  const base = savedCreds && typeof savedCreds === 'object' ? { ...savedCreds } : {};
  if (!incomingCreds || typeof incomingCreds !== 'object') {
    return base;
  }

  const merged: Record<string, any> = { ...base };
  for (const [k, v] of Object.entries(incomingCreds)) {
    const strVal = typeof v === 'string' ? v.trim() : v;
    if (typeof strVal === 'string' && (strVal.includes('****') || strVal === '******')) {
      // Keep previously saved unmasked credential if available
      if (base[k]) merged[k] = base[k];
    } else if (strVal !== undefined && strVal !== '') {
      merged[k] = strVal;
    }
  }
  return merged;
}
