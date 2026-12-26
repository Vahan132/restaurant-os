'use client';

import { useTranslations } from 'next-intl';
import Link from 'next/link';

import { useNavSections } from '@/components/shell/nav-sections';
import { Icon } from '@/components/ui/icons';
import { usePinsStore } from '@/stores/pins';

/** NAV-2 — the pages this user pinned, as shortcuts on Home. */
export function PinnedPages() {
  const t = useTranslations('nav');
  const pins = usePinsStore((s) => s.pins);
  const sections = useNavSections();
  const pages = sections.flatMap((s) =>
    s.groups.flatMap((g) => g.pages.map((pg) => ({ ...pg, color: s.color }))),
  );
  const pinned = pins
    .map((id) => pages.find((pg) => pg.id === id))
    .filter((pg): pg is (typeof pages)[number] => !!pg && !pg.needsCloud);

  return (
    <section className="space-y-2">
      <h2 className="text-sm font-semibold text-ink-muted">{t('pinned')}</h2>
      {pinned.length === 0 ? (
        <p className="rounded-xl border border-dashed border-line-strong px-4 py-3 text-sm text-ink-muted">
          {t('pinnedEmpty')}
        </p>
      ) : (
        <div className="flex flex-wrap gap-2">
          {pinned.map((pg) => (
            <Link
              key={pg.id}
              href={pg.href}
              className="flex min-h-11 items-center gap-2.5 rounded-xl border border-line bg-white py-1.5 pl-1.5 pr-3.5 text-sm font-semibold text-ink transition hover:-translate-y-0.5 hover:shadow-pop"
            >
              <span
                className="grid h-8 w-8 place-items-center rounded-lg"
                style={{
                  color: pg.color,
                  background: `color-mix(in srgb, ${pg.color} 13%, white)`,
                }}
              >
                <Icon name={pg.icon} size={15} />
              </span>
              {pg.title}
            </Link>
          ))}
        </div>
      )}
    </section>
  );
}
