import { describe, expect, it } from 'vitest';
import { buildPgPoolConfig } from './index';

describe('buildPgPoolConfig (node-postgres + Supavisor port 6543 safety)', () => {
  it('enforces strict TLS verification when DATABASE_CA_CERT is provided for Supabase', () => {
    const opts = buildPgPoolConfig(
      'postgresql://postgres.ref:pw@aws-1-ap-south-1.pooler.supabase.com:6543/postgres?pgbouncer=true',
      {
        NODE_ENV: 'production',
        DATABASE_CA_CERT: '-----BEGIN CERTIFICATE-----\\nTESTCERT\\n-----END CERTIFICATE-----',
      },
    );
    expect(opts.max).toBe(5);
    expect(opts.allowExitOnIdle).toBe(true);
    expect(opts.ssl).toEqual({
      rejectUnauthorized: true,
      ca: '-----BEGIN CERTIFICATE-----\nTESTCERT\n-----END CERTIFICATE-----',
    });
  });

  it('falls back to unverified TLS only for Supabase hosts when DATABASE_CA_CERT is unset, and verifies other remote hosts', () => {
    const supabaseFallback = buildPgPoolConfig(
      'postgresql://postgres.ref:pw@aws-1-ap-south-1.pooler.supabase.com:6543/postgres?pgbouncer=true',
      { NODE_ENV: 'production' },
    );
    expect(supabaseFallback.ssl).toEqual({ rejectUnauthorized: false });

    const otherRemote = buildPgPoolConfig(
      'postgresql://user:pw@db.example.com:5432/postgres',
      { NODE_ENV: 'production' },
    );
    expect(otherRemote.ssl).toEqual({ rejectUnauthorized: true });
  });

  it('caps build-time static worker pool to 2 connections and disables SSL on localhost', () => {
    const buildOpts = buildPgPoolConfig(
      'postgresql://postgres.ref:pw@aws-1-ap-south-1.pooler.supabase.com:6543/postgres',
      { NODE_ENV: 'production', NEXT_PHASE: 'phase-production-build' },
    );
    expect(buildOpts.max).toBe(2);

    const localOpts = buildPgPoolConfig('postgresql://postgres:pw@localhost:5432/postgres', {
      NODE_ENV: 'development',
    });
    expect(localOpts.max).toBe(10);
    expect(localOpts.ssl).toBe(false);
  });
});
