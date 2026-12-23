import { describe, expect, it } from 'vitest';
import { buildPostgresClientOptions } from './index';

describe('buildPostgresClientOptions (Supavisor port 6543 safety)', () => {
  it('enforces prepare=false, fetch_types=false, and max_pipeline=0 in production', () => {
    const opts = buildPostgresClientOptions({ NODE_ENV: 'production' });
    expect(opts.prepare).toBe(false);
    expect(opts.fetch_types).toBe(false);
    expect(opts.max_pipeline).toBe(0);
    expect(opts.max).toBe(5);
  });

  it('caps build-time static worker pool to 2 connections while keeping Supavisor flags', () => {
    const opts = buildPostgresClientOptions({
      NODE_ENV: 'production',
      NEXT_PHASE: 'phase-production-build',
    });
    expect(opts.prepare).toBe(false);
    expect(opts.fetch_types).toBe(false);
    expect(opts.max_pipeline).toBe(0);
    expect(opts.max).toBe(2);
  });
});
