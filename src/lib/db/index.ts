import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from './schema';

const globalForDb = globalThis as unknown as {
  pgClientV2: ReturnType<typeof postgres> | undefined;
};

export type PostgresClientOptions = postgres.Options<Record<string, never>> & {
  max_pipeline?: number;
};

/**
 * Pure builder for postgres.js options against Supabase Supavisor Transaction Pooler (port 6543).
 * - prepare: false avoids named prepared statements across pooled backends;
 * - fetch_types: false avoids initial pg_type pipeline deadlocks on port 6543;
 * - max_pipeline: 0 disables client-side query pipelining so Flush-based unnamed
 *   extended queries never desync or hang on Supavisor transaction boundaries
 *   when concurrent queries exceed `max`.
 */
export function buildPostgresClientOptions(
  env: { NEXT_PHASE?: string; NODE_ENV?: string } = process.env,
): PostgresClientOptions {
  const maxConnections =
    env.NEXT_PHASE === 'phase-production-build'
      ? 2
      : env.NODE_ENV === 'production'
        ? 5
        : 10;

  return {
    prepare: false,
    fetch_types: false,
    max_pipeline: 0,
    max: maxConnections,
    idle_timeout: 20,
    max_lifetime: 60 * 5,
    connect_timeout: 10,
  };
}

function createClient() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('DATABASE_URL is required (use Supabase Supavisor Transaction Pooler port 6543)');
  }

  return postgres(connectionString, buildPostgresClientOptions());
}

let cachedDb: ReturnType<typeof drizzle<typeof schema>> | undefined;

export function getDb() {
  if (!cachedDb) {
    const client = globalForDb.pgClientV2 ?? createClient();
    if (process.env.NODE_ENV !== 'production') {
      globalForDb.pgClientV2 = client;
    }
    cachedDb = drizzle(client, { schema });
  }
  return cachedDb;
}

export type Database = ReturnType<typeof getDb>;
export { schema };
