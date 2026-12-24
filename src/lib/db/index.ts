import { attachDatabasePool } from '@vercel/functions';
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
 * - TLS: enforces `rejectUnauthorized: true` whenever `DATABASE_CA_CERT` is
 *   provided (recommended: Supabase `prod-ca-2021.crt`) or for non-Supabase
 *   remote hosts. Falls back to `rejectUnauthorized: false` only for Supabase
 *   hosts when `DATABASE_CA_CERT` is not yet configured (Supabase's pooler uses
 *   a Supabase-issued root CA not in Node's default trust store).
 */
export function buildPgPoolConfig(
  connectionString: string,
  env: { NEXT_PHASE?: string; NODE_ENV?: string; DATABASE_CA_CERT?: string } = process.env,
): PoolConfig {
  const maxConnections =
    env.NEXT_PHASE === 'phase-production-build'
      ? 2
      : env.NODE_ENV === 'production'
        ? 5
        : 10;

  let hostname = '';
  try {
    hostname = new URL(connectionString).hostname.toLowerCase();
  } catch {
    hostname = '';
  }

  const isLocal = hostname === 'localhost' || hostname === '127.0.0.1';
  const isSupabaseHost =
    hostname.endsWith('.supabase.com') || hostname.endsWith('.supabase.co');
  const rawCa = env.DATABASE_CA_CERT?.trim();
  const normalizedCa = rawCa ? rawCa.replace(/\\n/g, '\n') : undefined;

  let ssl: PoolConfig['ssl'];
  if (isLocal) {
    ssl = false;
  } else if (normalizedCa) {
    ssl = { rejectUnauthorized: true, ca: normalizedCa };
  } else if (isSupabaseHost) {
    ssl = { rejectUnauthorized: false };
  } else {
    ssl = { rejectUnauthorized: true };
  }

  return {
    connectionString,
    max: maxConnections,
    idleTimeoutMillis: 20_000,
    connectionTimeoutMillis: 10_000,
    allowExitOnIdle: true,
    ssl,
  };
}

function createPool(): Pool {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('DATABASE_URL is required (use Supabase Supavisor Transaction Pooler port 6543)');
  }

  const config = buildPgPoolConfig(connectionString);
  if (
    process.env.NODE_ENV === 'production' &&
    typeof config.ssl === 'object' &&
    config.ssl !== null &&
    config.ssl.rejectUnauthorized === false
  ) {
    console.warn(
      '[db] DATABASE_CA_CERT is not set; TLS certificate verification is disabled for Supabase pooler. Set DATABASE_CA_CERT to Supabase prod-ca-2021.crt to enable strict verification.',
    );
  }

  const pool = new Pool(config);
  // Ensure Vercel Fluid Compute closes idle connections cleanly before function suspension
  attachDatabasePool(pool);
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
