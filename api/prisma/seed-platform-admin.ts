/**
 * PLATFORM-ADMIN-SEED — ensure a platform SUPER_ADMIN exists (default
 * support@artrestos.am). Safe on servers: never touches other data.
 *
 *   SEED_ADMIN_EMAIL     default support@artrestos.am
 *   SEED_ADMIN_NAME      default "ArtRestOS Support"
 *   SEED_ADMIN_PASSWORD  optional; if absent a strong one is generated and printed ONCE
 *   --reset-password     also reset the password of an existing admin with that email
 *
 * Run in the cloud api container:
 *   docker compose exec api node node_modules/ts-node/dist/bin.js --transpile-only prisma/seed-platform-admin.ts
 * Then sign in at https://platform.artrestos.am and change the password (top right → Change password).
 */
import { PrismaClient } from '@prisma/client';
import * as argon2 from 'argon2';
import { randomBytes } from 'node:crypto';

/* eslint-disable no-console */

export function generatePassword(): string {
  // 18 url-safe chars + guaranteed letter and digit (meets the platform password rule).
  return `${randomBytes(14).toString('base64url')}a7`;
}

async function main(): Promise<void> {
  const prisma = new PrismaClient();
  try {
    const email = (process.env.SEED_ADMIN_EMAIL ?? 'support@artrestos.am').trim().toLowerCase();
    const fullName = process.env.SEED_ADMIN_NAME ?? 'ArtRestOS Support';
    const resetPassword = process.argv.includes('--reset-password');
    const given = process.env.SEED_ADMIN_PASSWORD;
    const password = given && given.length >= 8 ? given : generatePassword();
    const hash = () => argon2.hash(password, { type: argon2.argon2id });

    const existing = await prisma.platformUser.findUnique({ where: { email } });
    if (existing && !existing.deletedAt) {
      if (!resetPassword) {
        console.log(
          `PLATFORM-ADMIN: ${email} already exists — unchanged (pass --reset-password to reset it).`,
        );
        return;
      }
      await prisma.platformUser.update({
        where: { id: existing.id },
        data: { passwordHash: await hash(), status: 'ACTIVE', role: 'SUPER_ADMIN' },
      });
      await prisma.platformRefreshToken.updateMany({
        where: { platformUserId: existing.id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      console.log(`PLATFORM-ADMIN: password of ${email} reset.`);
    } else if (existing) {
      await prisma.platformUser.update({
        where: { id: existing.id },
        data: {
          passwordHash: await hash(),
          status: 'ACTIVE',
          role: 'SUPER_ADMIN',
          deletedAt: null,
          fullName,
        },
      });
      console.log(`PLATFORM-ADMIN: restored deleted SUPER_ADMIN ${email}.`);
    } else {
      await prisma.platformUser.create({
        data: {
          email,
          fullName,
          passwordHash: await hash(),
          role: 'SUPER_ADMIN',
          status: 'ACTIVE',
        },
      });
      console.log(`PLATFORM-ADMIN: created SUPER_ADMIN ${email}.`);
    }
    if (!given) {
      console.log(`PLATFORM-ADMIN: generated password (shown once): ${password}`);
    }
  } finally {
    await prisma.$disconnect();
  }
}

if (require.main === module) {
  main().catch((err) => {
    console.error('PLATFORM-ADMIN seed failed:', err);
    process.exitCode = 1;
  });
}
