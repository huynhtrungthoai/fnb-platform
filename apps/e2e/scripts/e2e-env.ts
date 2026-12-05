import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

/** Repo root, two levels above `apps/e2e`. */
export const REPO_ROOT = resolve(import.meta.dirname, '../../..');

/**
 * Ports of the E2E servers: next to the dev ones (4000, 5173, 5174) so a running `pnpm dev` is
 * never reused by mistake and never touched.
 */
export const E2E_PORTS = { api: 4100, admin: 5183, pos: 5184 } as const;

export const API_URL = `http://localhost:${String(E2E_PORTS.api)}`;
export const ADMIN_URL = `http://localhost:${String(E2E_PORTS.admin)}`;
export const POS_URL = `http://localhost:${String(E2E_PORTS.pos)}`;

/** Redis database of the E2E run: dev uses 0, integration tests 15. */
const E2E_REDIS_DATABASE = 14;

/** Super admin of the E2E database (seed); a development value only. */
export const E2E_OWNER = { username: 'owner', password: 'e2e-only-owner-2026', pin: '246810' };

/** Reads the root `.env`, or `.env.example` on a fresh clone, without overriding what is set. */
export function loadRootEnv(): void {
  for (const name of ['.env', '.env.example']) {
    const path = resolve(REPO_ROOT, name);
    if (existsSync(path)) {
      process.loadEnvFile(path);
      return;
    }
  }
}

/** Connection strings of the E2E run, derived from the dev ones: database `<name>_e2e`. */
export function e2eConnections(): {
  adminDatabaseUrl: string;
  databaseUrl: string;
  redisUrl: string;
} {
  loadRootEnv();
  const adminDatabaseUrl = process.env.DATABASE_URL ?? '';
  if (adminDatabaseUrl.length === 0) {
    throw new Error('DATABASE_URL is not set; copy .env.example to .env.');
  }
  const database = new URL(process.env.E2E_DATABASE_URL ?? adminDatabaseUrl);
  if (process.env.E2E_DATABASE_URL === undefined) {
    database.pathname = `${database.pathname.replace(/_e2e$/, '')}_e2e`;
  }
  if (!database.pathname.endsWith('_e2e')) {
    // The E2E database is dropped on every run; refuse anything else.
    throw new Error(`Refusing to run E2E against ${database.pathname}: name must end with _e2e`);
  }
  const redis = new URL(process.env.REDIS_URL ?? 'redis://localhost:6379');
  redis.pathname = `/${String(E2E_REDIS_DATABASE)}`;
  return { adminDatabaseUrl, databaseUrl: database.toString(), redisUrl: redis.toString() };
}

/** Environment of the API under test. */
export function apiEnv(): Record<string, string> {
  const { databaseUrl, redisUrl } = e2eConnections();
  return {
    // `test`: fast PIN hashing and the recording Discord transport, so nothing leaves the machine.
    NODE_ENV: 'test',
    API_PORT: String(E2E_PORTS.api),
    CORS_ORIGINS: `${ADMIN_URL},${POS_URL}`,
    DATABASE_URL: databaseUrl,
    REDIS_URL: redisUrl,
    QUEUE_WORKERS: 'true',
    DISCORD_WEBHOOK_URL: '',
    DISCORD_BRANCH_WEBHOOKS: '',
    SEED_OWNER_USERNAME: E2E_OWNER.username,
    SEED_OWNER_PASSWORD: E2E_OWNER.password,
    SEED_OWNER_PIN: E2E_OWNER.pin,
    SEED_BRANCH_CODE: 'Q1',
  };
}
