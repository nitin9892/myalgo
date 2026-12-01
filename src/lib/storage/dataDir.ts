import fs from 'fs';
import os from 'os';
import path from 'path';

let cachedDir: string | null = null;

/**
 * Returns a writable directory for local/ephemeral file cache.
 * Uses process.cwd()/data in local/VM deployments and falls back to os.tmpdir()
 * on read-only serverless filesystems (e.g. Vercel).
 */
export function getSafeDataDir(): string {
  if (cachedDir) return cachedDir;

  const preferred = process.env.VERCEL
    ? path.join(os.tmpdir(), 'myalgo_data')
    : path.join(process.cwd(), 'data');

  try {
    if (!fs.existsSync(preferred)) {
      fs.mkdirSync(preferred, { recursive: true });
    }
    fs.accessSync(preferred, fs.constants.W_OK);
    cachedDir = preferred;
    return cachedDir;
  } catch {
    const tmpFallback = path.join(os.tmpdir(), 'myalgo_data');
    try {
      if (!fs.existsSync(tmpFallback)) {
        fs.mkdirSync(tmpFallback, { recursive: true });
      }
    } catch {}
    cachedDir = tmpFallback;
    return cachedDir;
  }
}
