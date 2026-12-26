'use client';

import { useTranslations } from 'next-intl';
import Link from 'next/link';
import type { CSSProperties } from 'react';

import { useActivePage, useNavSections } from '@/components/shell/nav-sections';
import { Icon } from '@/components/ui/icons';
import { usePinsStore } from '@/stores/pins';

/**
 * NAV-2 — the side menu of the section you are in, grouped (Inventory:
 * Every day / Purchasing / Kitchen / Catalog). Hidden on Home and in sections
 * with a single page. Below `lg` it becomes a row of chips above the page.
 */
export function SectionNav() {
  const t = useTranslations('nav');
  const sections = useNavSections();
  const { section: activeKey, pageId } = useActivePage();
  const pins = usePinsStore((s) => s.pins);
  const togglePin = usePinsStore((s) => s.toggle);

  const section = sections.find((s) => s.key === activeKey);
  const pages = section?.groups.flatMap((g) => g.pages) ?? [];
  if (!section || pages.length < 2) return null;
  const pinned = !!pageId && pins.includes(pageId);

  const item = (active: boolean, dim: boolean) =>
    `flex min-h-10 shrink-0 items-center gap-2.5 whitespace-nowrap rounded-lg lg:whitespace-normal lg:leading-snug px-2.5 py-1.5 text-sm font-semibold transition-colors ${
      active
        ? 'bg-[color-mix(in_srgb,var(--c)_12%,white)] text-[var(--c)] lg:shadow-[inset_3px_0_0_var(--c)]'
        : 'text-ink hover:bg-canvas'
    } ${dim ? 'pointer-events-none opacity-40' : ''}`;

  return (
    <nav
      aria-label={section.title}
      style={{ '--c': section.color } as CSSProperties}
      className="no-scrollbar flex gap-1 overflow-x-auto rounded-xl border border-line bg-white p-1.5 lg:sticky lg:top-0 lg:w-60 lg:shrink-0 lg:flex-col lg:gap-0.5 lg:self-start lg:overflow-visible lg:p-2"
    >
      {section.groups.map((g) => (
        <div key={g.key} className="contents lg:block">
          <p className="hidden px-2.5 pb-1 pt-2.5 text-xs font-bold text-ink-faint lg:block">
            {g.title}
          </p>
          {g.pages.map((pg) =>
            pg.needsCloud ? (
              <span key={pg.id} title={t('needsCloud')} className={item(false, true)}>
                <Icon name={pg.icon} />
                <span className="min-w-0 break-words">{pg.title}</span>
              </span>
            ) : (
              <Link
                key={pg.id}
                href={pg.href}
                aria-current={pageId === pg.id ? 'page' : undefined}
                className={item(pageId === pg.id, false)}
              >
                <Icon name={pg.icon} />
                <span className="min-w-0 break-words">{pg.title}</span>
              </Link>
            ),
          )}
        </div>
      ))}

      {pageId && (
        <button
          type="button"
          onClick={() => togglePin(pageId)}
          className="mt-2 hidden items-center gap-2 rounded-lg border-t border-line px-2.5 pb-1 pt-3 text-left text-xs font-semibold text-ink-muted hover:text-ink lg:flex"
        >
          <Icon name="pinned" size={14} strokeWidth={pinned ? 2.4 : 1.8} />
          <span className="min-w-0">{pinned ? t('unpinPage') : t('pinPage')}</span>
        </button>
      )}
    </nav>
  );
}
