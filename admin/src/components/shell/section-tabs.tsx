'use client';

import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { CSSProperties } from 'react';

import { useActivePage, useNavSections } from '@/components/shell/nav-sections';
import { Icon } from '@/components/ui/icons';

/**
 * NAV-2 — the row of section tabs under the top bar. Hovering or focusing a tab
 * opens its grouped page list; clicking it goes to the section's first page.
 * Below `md` the row scrolls sideways and the dropdowns are off (the section's
 * own side menu turns into chips there).
 */
export function SectionTabs() {
  const t = useTranslations('nav');
  const sections = useNavSections();
  const { section: activeSection, pageId } = useActivePage();
  const pathname = usePathname();
  const onHome = pathname === '/';

  const tab = (active: boolean) =>
    `flex h-11 items-center gap-2 whitespace-nowrap rounded-t-lg border-b-[3px] px-3.5 text-sm font-semibold transition-colors ${
      active
        ? 'border-[var(--c)] bg-white text-[var(--c)]'
        : 'border-transparent text-ink-muted hover:bg-white hover:text-ink'
    }`;

  return (
    <nav
      aria-label={t('sectionsLabel')}
      className="no-scrollbar flex shrink-0 gap-0.5 overflow-x-auto border-b border-line bg-canvas/95 px-3 pt-1 md:overflow-visible lg:px-5"
    >
      <Link href="/" className={tab(onHome)} style={{ '--c': '#BE4D2B' } as CSSProperties}>
        <Icon name="home" />
        {t('sections.home')}
      </Link>

      {sections.map((s) => {
        // On the hub, a section with nothing that runs offline is left out.
        if (!s.firstHref) return null;
        const active = activeSection === s.key;
        return (
          <div
            key={s.key}
            className="group relative shrink-0"
            style={{ '--c': s.color } as CSSProperties}
          >
            <Link
              href={s.firstHref}
              onClick={(e) => e.currentTarget.blur()}
              className={tab(active)}
              aria-haspopup="menu"
              aria-current={active ? 'true' : undefined}
            >
              <Icon name={s.icon} />
              {s.title}
              <Icon
                name="chevronDown"
                size={14}
                className="opacity-50 transition-transform group-hover:rotate-180"
              />
            </Link>

            <div
              role="menu"
              className="invisible absolute left-0 top-full z-40 hidden min-w-[17rem] rounded-xl border border-line bg-white p-1.5 opacity-0 shadow-pop transition-opacity group-hover:visible group-hover:opacity-100 group-has-[:focus-visible]:visible group-has-[:focus-visible]:opacity-100 md:block"
            >
              {s.groups.map((g) => (
                <div key={g.key}>
                  <p className="px-2.5 pb-1 pt-2 text-xs font-bold text-ink-faint">{g.title}</p>
                  {g.pages.map((pg) =>
                    pg.needsCloud ? (
                      <span
                        key={pg.id}
                        title={t('needsCloud')}
                        className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-semibold text-ink opacity-40"
                      >
                        <Icon name={pg.icon} />
                        {pg.title}
                      </span>
                    ) : (
                      <Link
                        key={pg.id}
                        role="menuitem"
                        href={pg.href}
                        onClick={(e) => e.currentTarget.blur()}
                        className={`flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-semibold hover:bg-canvas ${
                          pageId === pg.id
                            ? 'bg-[color-mix(in_srgb,var(--c)_11%,white)] text-[var(--c)]'
                            : 'text-ink'
                        }`}
                      >
                        <Icon name={pg.icon} />
                        {pg.title}
                      </Link>
                    ),
                  )}
                </div>
              ))}
            </div>
          </div>
        );
      })}
    </nav>
  );
}
