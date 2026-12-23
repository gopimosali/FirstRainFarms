import { describe, expect, it } from 'vitest';
import { buildPgPoolConfig } from './index';

describe('buildPgPoolConfig (node-postgres + Supavisor port 6543 safety)', () => {
  it('configures TLS, pool limit 5, and allowExitOnIdle in production for Supabase', () => {
    const opts = buildPgPoolConfig(
      'postgresql://postgres.ref:pw@aws-1-ap-south-1.pooler.supabase.com:6543/postgres?pgbouncer=true',
      { NODE_ENV: 'production' },
    );
    expect(opts.max).toBe(5);
    expect(opts.allowExitOnIdle).toBe(true);
    expect(opts.ssl).toEqual({ rejectUnauthorized: false });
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
