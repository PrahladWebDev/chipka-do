import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

export function loadEnv() {
  const file = path.join(ROOT, '.env');
  if (!fs.existsSync(file)) return;
  for (const row of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = row.match(/^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^(["'])(.*)\1$/, '$2');
  }
}
export function readConfig(env = process.env) {
  const production = env.NODE_ENV === 'production';
  const num = (k, d) => { const n = Number(env[k] || d); if (!Number.isFinite(n) || n <= 0) throw new Error(`${k} must be a positive number`); return n; };
  const c = {
    production, port: num('PORT', 4230), host: env.HOST || (production ? '127.0.0.1' : '0.0.0.0'),
    publicUrl: (env.PUBLIC_URL || `http://localhost:${env.PORT || 4230}`).replace(/\/+$/, ''),
    redis: env.REDIS_HOST ? { host: env.REDIS_HOST, port: num('REDIS_PORT', 6379), password: env.REDIS_PASSWORD || undefined, db: Number(env.REDIS_DB || 0) } : null,
    maxPasteBytes: num('MAX_PASTE_KB', 512) * 1024, maxStoreBytes: num('MAX_STORE_MB', 200) * 1024 * 1024
  };
  const bad = [];
  if (production && !/^https:\/\//.test(c.publicUrl)) bad.push('PUBLIC_URL must start with https://');
  if (production && !c.redis) bad.push('REDIS_HOST is needed, or every restart would delete all pastes');
  if (bad.length) throw new Error(bad.join('\n- '));
  return c;
}
