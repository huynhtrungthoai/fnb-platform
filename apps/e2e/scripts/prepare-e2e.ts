import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';

import { Redis } from 'ioredis';
import pg from 'pg';

import { apiEnv, e2eConnections, REPO_ROOT } from './e2e-env.ts';

/**
 * Before `playwright test` (M7-08): a fresh `<name>_e2e` database with the migrations and the
 * seed, and an empty Redis database 14. The dev database and Redis database 0 are never touched.
 * Needs `pnpm infra:up` and a built API (`pnpm e2e` builds it first).
 */
async function main(): Promise<void> {
  const { adminDatabaseUrl, databaseUrl, redisUrl } = e2eConnections();
  const name = decodeURIComponent(new URL(databaseUrl).pathname.slice(1));
  const admin = new pg.Client({ connectionString: adminDatabaseUrl });
  await admin.connect();
  try {
    await admin.query(`drop database if exists "${name}" with (force)`);
    await admin.query(`create database "${name}"`);
  } finally {
    await admin.end();
  }

  const redis = new Redis(redisUrl, { lazyConnect: true });
  await redis.connect();
  await redis.flushdb();
  redis.disconnect();

  const cli = resolve(REPO_ROOT, 'apps/api/dist/cli.js');
  for (const command of ['migrate', 'seed']) {
    const result = spawnSync(process.execPath, [cli, command], {
      cwd: resolve(REPO_ROOT, 'apps/api'),
      env: { ...process.env, ...apiEnv() },
      stdio: 'inherit',
    });
    if (result.status !== 0) {
      throw new Error(`api cli ${command} failed (exit ${String(result.status)})`);
    }
  }
  process.stdout.write(`E2E database ${name} ready.\n`);
}

await main();
