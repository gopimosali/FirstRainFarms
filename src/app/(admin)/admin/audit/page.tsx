import { desc } from 'drizzle-orm';
import { requirePermission } from '@/lib/auth/guards';
import { getDb, schema } from '@/lib/db';

export const dynamic = 'force-dynamic';

export default async function AdminAuditPage() {
  await requirePermission('audit:read');
  const db = getDb();
  const logs = await db
    .select()
    .from(schema.auditLogs)
    .orderBy(desc(schema.auditLogs.createdAt))
    .limit(100);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-heading text-2xl font-bold text-frf-forest">Activity Log</h1>
        <p className="mt-1 text-sm text-frf-forest/70">
          A permanent record of important store, order, payment, and team changes.
        </p>
      </div>
      <div className="frf-paper-card overflow-x-auto rounded-2xl">
        <table className="w-full text-left text-xs">
          <thead className="bg-frf-cream-dark/60 text-frf-forest/75 uppercase">
            <tr>
              <th className="px-4 py-3">Time (UTC)</th>
              <th className="px-4 py-3">Action</th>
              <th className="px-4 py-3">Entity</th>
              <th className="px-4 py-3">Actor</th>
              <th className="px-4 py-3">IP</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-frf-forest/10">
            {logs.map((l) => (
              <tr key={l.id}>
                <td className="px-4 py-3 font-mono">{l.createdAt.toISOString()}</td>
                <td className="px-4 py-3 font-semibold text-frf-forest">{l.action}</td>
                <td className="px-4 py-3 font-mono">
                  {l.entityType}:{l.entityId.slice(0, 8)}
                </td>
                <td className="px-4 py-3 font-mono">{l.actorUserId?.slice(0, 8) ?? 'system'}</td>
                <td className="px-4 py-3 font-mono">{l.ipAddress ?? '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
