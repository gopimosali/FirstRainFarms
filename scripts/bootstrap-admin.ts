import fs from 'node:fs';
import path from 'node:path';
import { sql } from 'drizzle-orm';
import { PERMISSIONS } from '../src/lib/auth/permissions';
import { getDb, schema } from '../src/lib/db';

function loadEnvLocal() {
  const envPath = path.resolve(process.cwd(), '.env.local');
  if (!fs.existsSync(envPath)) return;
  const content = fs.readFileSync(envPath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx === -1) continue;
    const key = line.slice(0, eqIdx).trim();
    let val = line.slice(eqIdx + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (!process.env[key]) {
      process.env[key] = val;
    }
  }
}

async function main() {
  loadEnvLocal();

  const rawEmail = process.argv[2]?.trim().toLowerCase();
  if (!rawEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail)) {
    console.error('Usage: npm run admin:bootstrap -- founder@gmail.com');
    process.exit(1);
  }

  if (!process.env.DATABASE_URL) {
    console.error('DATABASE_URL is missing. Add it to .env.local before running admin:bootstrap.');
    process.exit(1);
  }

  const db = getDb();
  const perms = Object.values(PERMISSIONS);

  const result = await db.transaction(async (tx) => {
    const existing = await tx
      .select()
      .from(schema.users)
      .where(sql`LOWER(${schema.users.email}) = ${rawEmail}`)
      .limit(1);

    let userId: string;
    let created = false;
    if (existing[0]) {
      userId = existing[0].id;
      await tx
        .update(schema.users)
        .set({
          emailVerified: true,
          emailIsSynthetic: false,
          status: 'ACTIVE',
        })
        .where(sql`${schema.users.id} = ${userId}`);
    } else {
      const displayName = rawEmail.split('@')[0] || 'Founder Admin';
      const [inserted] = await tx
        .insert(schema.users)
        .values({
          email: rawEmail,
          name: displayName,
          emailVerified: true,
          emailIsSynthetic: false,
          status: 'ACTIVE',
        })
        .returning({ id: schema.users.id });
      userId = inserted!.id;
      created = true;
    }

    for (const permission of perms) {
      await tx
        .insert(schema.permissionUser)
        .values({
          userId,
          permission,
          assignedBy: userId,
        })
        .onConflictDoNothing();
    }

    await tx.insert(schema.auditLogs).values({
      actorUserId: userId,
      action: 'BOOTSTRAP_SUPER_ADMIN',
      entityType: 'USER',
      entityId: userId,
      afterJson: {
        email: rawEmail,
        permissions_granted: perms.length,
        created_user: created,
      },
    });

    return { userId, created, count: perms.length };
  });

  console.log(
    `Success! ${result.created ? 'Created' : 'Updated'} ${rawEmail} (${result.userId}) with all ${result.count} super_admin permissions.`,
  );
  console.log('Sign in with Google using this email at /login, then open /admin.');
  process.exit(0);
}

main().catch((err) => {
  console.error('Bootstrap failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
