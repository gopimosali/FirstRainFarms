import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool, type PoolConfig } from 'pg';
import * as schema from './schema';

const globalForDb = globalThis as unknown as {
  pgPool: Pool | undefined;
};

/**
 * Pure builder for node-postgres (`pg`) Pool options against Supabase Supavisor
 * Transaction Pooler (port 6543):
 * - node-postgres uses unnamed extended queries by default (never sends named
 *   PREPARE statements across pooled backends, and never pipelines Flush-based
 *   extended queries across connections, avoiding both Supavisor pipelining
 *   deadlocks and `UNSAFE_TRANSACTION` errors inside `db.transaction()`).
 */
export function buildPgPoolConfig(
  connectionString: string,
  env: { NEXT_PHASE?: string; NODE_ENV?: string } = process.env,
): PoolConfig {
  const maxConnections =
    env.NEXT_PHASE === 'phase-production-build'
      ? 2
      : env.NODE_ENV === 'production'
        ? 5
        : 10;

  let isLocal = false;
  try {
    const parsed = new URL(connectionString);
    isLocal = parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
  } catch {
    isLocal = false;
  }

  return {
    connectionString,
    max: maxConnections,
    idleTimeoutMillis: 20_000,
    connectionTimeoutMillis: 10_000,
    allowExitOnIdle: true,
    ssl: isLocal ? false : { rejectUnauthorized: false },
  };
}

function createPool(): Pool {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('DATABASE_URL is required (use Supabase Supavisor Transaction Pooler port 6543)');
  }

  const pool = new Pool(buildPgPoolConfig(connectionString));
  // Prevent unhandled error events from idle clients dropped by Supavisor
  pool.on('error', (err) => {
    console.error('[db] Idle pg client error:', err.message);
  });
  return pool;
}

let cachedDb: ReturnType<typeof drizzle<typeof schema>> | undefined;

export function getDb() {
  if (!cachedDb) {
    const pool = globalForDb.pgPool ?? createPool();
    if (process.env.NODE_ENV !== 'production') {
      globalForDb.pgPool = pool;
    }
    cachedDb = drizzle(pool, { schema });
  }
  return cachedDb;
}

export type Database = ReturnType<typeof getDb>;
export { schema };
