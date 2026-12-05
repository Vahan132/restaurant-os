/**
 * DATA-RESET-1 — wipe every restaurant / account / platform-user row from the
 * database but KEEP the platform reference data:
 *
 *   catalog_categories, catalog_items            (kitchen ingredient catalog)
 *   consumer_attribute_categories / _values      (cuisine / feature taxonomy)
 *   plans                                        (subscription plans)
 *   platform_email_settings                      (Resend config)
 *   _prisma_migrations                           (schema history)
 *
 * Everything else (organizations, restaurants, users, menus, orders, inventory,
 * reservations, platform users, hubs, audit log, …) is TRUNCATEd.
 *
 * Dry run (default) prints what would be wiped. To actually wipe:
 *   CONFIRM_RESET=wipe-all-data node … prisma/reset-keep-catalog.ts --yes
 *
 * Runs in ONE transaction and rolls back if any kept table lost rows.
 */
import { PrismaClient } from '@prisma/client';

/* eslint-disable no-console */

export const KEEP_TABLES = [
  '_prisma_migrations',
  'catalog_categories',
  'catalog_items',
  'consumer_attribute_categories',
  'consumer_attribute_values',
  'plans',
  'platform_email_settings',
] as const;

export const CONFIRM_PHRASE = 'wipe-all-data';

const quote = (t: string) => `"${t.replace(/"/g, '""')}"`;

export function tablesToWipe(all: string[], keep: readonly string[] = KEEP_TABLES): string[] {
  const k = new Set(keep);
  return all.filter((t) => !k.has(t)).sort();
}

async function counts(prisma: PrismaClient, tables: string[]): Promise<Record<string, number>> {
  const out: Record<string, number> = {};
  for (const t of tables) {
    const rows = await prisma.$queryRawUnsafe<{ n: bigint }[]>(
      `SELECT count(*)::bigint AS n FROM ${quote(t)}`,
    );
    out[t] = Number(rows[0]?.n ?? 0);
  }
  return out;
}

async function main(): Promise<void> {
  const execute = process.argv.includes('--yes');
  const prisma = new PrismaClient();
  try {
    const all = (
      await prisma.$queryRawUnsafe<{ table_name: string }[]>(
        `SELECT table_name FROM information_schema.tables
          WHERE table_schema = current_schema() AND table_type = 'BASE TABLE'`,
      )
    ).map((r) => r.table_name);
    const keep = KEEP_TABLES.filter((t) => all.includes(t));
    const wipe = tablesToWipe(all);

    const keptBefore = await counts(prisma, keep);
    const wipeCounts = await counts(prisma, wipe);
    const nonEmpty = wipe.filter((t) => wipeCounts[t] > 0);

    console.log('KEEP (untouched):');
    for (const t of keep) console.log(`  ${t.padEnd(34)} ${keptBefore[t]} rows`);
    console.log(`WIPE: ${wipe.length} tables, ${nonEmpty.length} with data:`);
    for (const t of nonEmpty) console.log(`  ${t.padEnd(34)} ${wipeCounts[t]} rows`);

    if (!execute) {
      console.log(
        `\nDry run — nothing changed. Re-run with CONFIRM_RESET=${CONFIRM_PHRASE} and --yes.`,
      );
      return;
    }
    if (process.env.CONFIRM_RESET !== CONFIRM_PHRASE) {
      console.error(`Refusing: set CONFIRM_RESET=${CONFIRM_PHRASE} to confirm.`);
      process.exitCode = 2;
      return;
    }
    if (wipe.length === 0) {
      console.log('Nothing to wipe.');
      return;
    }

    await prisma.$transaction(
      async (tx) => {
        await tx.$executeRawUnsafe(
          `TRUNCATE TABLE ${wipe.map(quote).join(', ')} RESTART IDENTITY CASCADE`,
        );
        // CASCADE must never reach the kept tables — verify inside the transaction.
        for (const t of keep) {
          const rows = await tx.$queryRawUnsafe<{ n: bigint }[]>(
            `SELECT count(*)::bigint AS n FROM ${quote(t)}`,
          );
          const after = Number(rows[0]?.n ?? 0);
          if (after !== keptBefore[t]) {
            throw new Error(`Kept table ${t} changed (${keptBefore[t]} → ${after}); rolled back.`);
          }
        }
      },
      { timeout: 120_000 },
    );
    console.log(
      `\nDone: ${wipe.length} tables wiped; catalog, taxonomy, plans and email settings kept.`,
    );
  } finally {
    await prisma.$disconnect();
  }
}

if (require.main === module) {
  main().catch((err) => {
    console.error('RESET failed:', err);
    process.exitCode = 1;
  });
}
