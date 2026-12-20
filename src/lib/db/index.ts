import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from './schema';

const globalForDb = globalThis as unknown as {
  pgClient: ReturnType<typeof postgres> | undefined;
};

function createClient() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('DATABASE_URL is required (use Supabase Supavisor Transaction Pooler port 6543)');
  }

  return postgres(connectionString, {
    // Mandatory for Supabase Supavisor Transaction Pooler (port 6543)
    prepare: false,
    max: process.env.NODE_ENV === 'production' ? 5 : 10,
    idle_timeout: 20,
    connect_timeout: 10,
  });
}

let cachedDb: ReturnType<typeof drizzle<typeof schema>> | undefined;

export function getDb() {
  if (!cachedDb) {
    const client = globalForDb.pgClient ?? createClient();
    if (process.env.NODE_ENV !== 'production') {
      globalForDb.pgClient = client;
    }
    cachedDb = drizzle(client, { schema });
  }
  return cachedDb;
}

export type Database = ReturnType<typeof getDb>;
export { schema };
