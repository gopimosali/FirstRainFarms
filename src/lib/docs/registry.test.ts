import { describe, expect, it } from 'vitest';
import {
  ALL_GUIDE_DOCS,
  CORE_GUIDE_DOCS,
  getGuideDocEntry,
  loadGuideDocument,
  resolveGuideLink,
  searchGuideDocuments,
} from './registry';

describe('Internal guide docs registry', () => {
  it('loads every allowlisted core and module markdown document from docs/', async () => {
    for (const doc of ALL_GUIDE_DOCS) {
      const loaded = await loadGuideDocument(doc.slug);
      expect(loaded.entry.slug).toBe(doc.slug);
      expect(loaded.content.length).toBeGreaterThan(100);
    }
  });

  it('safely falls back to the Staff guide for unknown or traversal slugs', () => {
    expect(getGuideDocEntry(undefined).slug).toBe('staff');
    expect(getGuideDocEntry('../../etc/passwd').slug).toBe('staff');
    expect(getGuideDocEntry('nonexistent').slug).toBe('staff');
  });

  it('rewrites internal markdown doc links into /admin/guide?doc=... URLs', () => {
    const staffEntry = CORE_GUIDE_DOCS[0]!;
    const devEntry = CORE_GUIDE_DOCS[1]!;

    expect(resolveGuideLink('DEVELOPER_GUIDE.md', staffEntry)).toEqual({
      type: 'internal',
      href: '/admin/guide?doc=developer',
    });
    expect(resolveGuideLink('modules/02-auth-rbac-and-permissions.md', devEntry)).toEqual({
      type: 'internal',
      href: '/admin/guide?doc=02-auth-rbac-and-permissions',
    });
    expect(resolveGuideLink('/admin/orders', staffEntry)).toEqual({
      type: 'internal',
      href: '/admin/orders',
    });
    expect(resolveGuideLink('https://firstrainfarms.com', staffEntry)).toEqual({
      type: 'external',
      href: 'https://firstrainfarms.com',
    });
    expect(resolveGuideLink('../src/lib/auth/permissions.ts', devEntry)).toMatchObject({
      type: 'code_ref',
    });
  });

  it('searches across internal guides and surfaces Batch Code in Staff Operations Guide', async () => {
    const hits = await searchGuideDocuments('Batch Code');
    expect(hits.length).toBeGreaterThan(0);
    expect(hits[0]?.entry.slug).toBe('staff');
  });
});
