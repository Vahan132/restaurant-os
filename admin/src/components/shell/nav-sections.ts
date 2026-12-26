'use client';

import { useTranslations } from 'next-intl';
import { usePathname, useSearchParams } from 'next/navigation';

import { EDGE_ALLOWED_NAV_KEYS, NAV_ITEMS } from '@/components/shell/nav-config';
import type { IconName } from '@/components/ui/icons';
import { usePermissionSets } from '@/lib/auth/use-permission';
import type { FeatureCode } from '@/lib/features/use-features';
import { useFeatures } from '@/lib/features/use-features';
import { useVenueWords } from '@/lib/features/venue';
import { useEdgeMode } from '@/lib/edge/use-edge-mode';

/**
 * NAV-2 — the admin's information architecture: five sections, each split
 * into groups of pages. Permissions, scopes, features and the edge rule are NOT
 * repeated here: each page names the NAV_ITEMS entry (`navKey`) that owns them,
 * so nav-config.ts stays the single source for route guarding.
 */
export type SectionKey = 'service' | 'menu' | 'inventory' | 'reports' | 'setup';

export interface PageDef {
  /** Stable id, also used for pins. */
  id: string;
  href: string;
  icon: IconName;
  /** Label key under `nav`. `tables` follows the venue wording. */
  label: string;
  /** NAV_ITEMS key that carries permissions / scope / feature / edge. */
  navKey: string;
  /** Extra feature for this page on top of the owner's. */
  feature?: FeatureCode;
}

export interface SectionDef {
  key: SectionKey;
  icon: IconName;
  /** Section colour, used for the active tab and side menu. */
  color: string;
  groups: { key: string; pages: PageDef[] }[];
}

const p = (
  id: string,
  href: string,
  icon: IconName,
  label: string,
  navKey: string,
  feature?: FeatureCode,
): PageDef => ({ id, href, icon, label, navKey, feature });

export const SECTIONS: SectionDef[] = [
  {
    key: 'service',
    icon: 'service',
    color: '#BE4D2B',
    groups: [
      {
        key: 'live',
        pages: [
          p('orders', '/orders', 'receipt', 'orders', 'orders'),
          p('tables', '/tables', 'table', 'tables', 'tables'),
          p('reservations', '/reservations', 'calendar', 'reservations', 'reservations'),
        ],
      },
      {
        key: 'guests',
        pages: [
          p('qr', '/qr-codes', 'qr', 'qr', 'qr'),
          p('consumerListing', '/consumer-listing', 'globe', 'consumerListing', 'consumerListing'),
        ],
      },
    ],
  },
  {
    key: 'menu',
    icon: 'book',
    color: '#B7791F',
    groups: [
      {
        key: 'menu',
        pages: [
          p('menuItems', '/menu', 'tag', 'menuItems', 'menu'),
          p('menuModifierGroups', '/menu/modifier-groups', 'layers', 'menuModifierGroups', 'menu'),
          p(
            'menuFiscalCodes',
            '/menu/fiscal-codes',
            'stamp',
            'menuFiscalCodes',
            'menu',
            'FISCAL_HDM',
          ),
        ],
      },
      {
        key: 'cost',
        pages: [p('invCosting', '/inventory/menu-costing', 'percent', 'invCosting', 'inventory')],
      },
    ],
  },
  {
    key: 'inventory',
    icon: 'box',
    color: '#2F6F5E',
    groups: [
      {
        key: 'everyDay',
        pages: [
          p('invStock', '/inventory/stock', 'box', 'invStock', 'inventory'),
          p('invDaily', '/inventory/daily-report', 'moon', 'invDaily', 'inventory'),
          p('invCorrections', '/inventory/corrections', 'wrench', 'invCorrections', 'inventory'),
          p('invWriteoffs', '/inventory/write-offs', 'trash', 'invWriteoffs', 'inventory'),
        ],
      },
      {
        key: 'purchasing',
        pages: [
          p('invReceipts', '/inventory/goods-receipts', 'truck', 'invReceipts', 'inventory'),
          p('invSuppliers', '/inventory/suppliers', 'store', 'invSuppliers', 'inventory'),
          p('invTransfers', '/inventory/transfers', 'swap', 'invTransfers', 'inventory'),
        ],
      },
      {
        key: 'kitchen',
        pages: [
          p('invProcesses', '/inventory/processes', 'flame', 'invProcesses', 'inventory'),
          p('invRuns', '/inventory/process-runs', 'play', 'invRuns', 'inventory'),
        ],
      },
      {
        key: 'catalog',
        pages: [
          p('invItems', '/inventory/items', 'tag', 'invItems', 'inventory'),
          p('invCategories', '/inventory/categories', 'folder', 'invCategories', 'inventory'),
          p('invLocations', '/inventory/locations', 'pin', 'invLocations', 'inventory'),
          p('invAdjustments', '/inventory/adjustments', 'plusMinus', 'invAdjustments', 'inventory'),
        ],
      },
    ],
  },
  {
    key: 'reports',
    icon: 'chart',
    color: '#3B5BA9',
    groups: [
      {
        key: 'reports',
        pages: [
          p('reports', '/reports', 'chart', 'salesReports', 'reports'),
          p('invReports', '/inventory/reports', 'box', 'stockReports', 'inventory'),
          p('salesImport', '/sales-import', 'upload', 'salesImport', 'salesImport'),
        ],
      },
    ],
  },
  {
    key: 'setup',
    icon: 'gear',
    color: '#5B5560',
    groups: [
      {
        key: 'restaurant',
        pages: [
          p('settings', '/settings', 'gear', 'restaurantSettings', 'settings'),
          p('branches', '/branches', 'building', 'branches', 'branches'),
        ],
      },
      {
        key: 'people',
        pages: [
          p('users', '/users', 'users', 'users', 'users'),
          p('staffPins', '/staff-pins', 'key', 'staffPins', 'staffPins'),
        ],
      },
      {
        key: 'hardware',
        pages: [
          p('devices', '/devices', 'tablet', 'devices', 'devices'),
          p('hubs', '/hubs', 'server', 'hubs', 'hubs'),
        ],
      },
      {
        key: 'money',
        pages: [
          p(
            'payments',
            '/settings?tab=payments',
            'card',
            'payments',
            'settings',
            'ONLINE_PAYMENTS',
          ),
          p('fiscal', '/settings?tab=fiscal', 'stamp', 'fiscalHdm', 'settings', 'FISCAL_HDM'),
        ],
      },
      {
        key: 'data',
        pages: [
          p('catalogTools', '/catalog-tools', 'database', 'catalogTools', 'catalogTools'),
          p('audit', '/audit', 'eye', 'audit', 'audit'),
        ],
      },
    ],
  },
];

export const ALL_PAGES: (PageDef & { section: SectionKey; group: string })[] = SECTIONS.flatMap(
  (s) => s.groups.flatMap((g) => g.pages.map((pg) => ({ ...pg, section: s.key, group: g.key }))),
);

/** On the hub, Settings is reachable but shows only the HDM tab. */
const EDGE_SETTINGS_PAGES = new Set(['fiscal']);

export interface VisiblePage extends PageDef {
  section: SectionKey;
  group: string;
  title: string;
  /** Allowed for this user, but the hub can't run it (shown dimmed). */
  needsCloud: boolean;
}

export interface VisibleSection extends Omit<SectionDef, 'groups'> {
  title: string;
  groups: { key: string; title: string; pages: VisiblePage[] }[];
  /** First page the user can open in this section. */
  firstHref: string | null;
}

/** Sections and pages this user may see, in order, already translated. */
export function useNavSections(): VisibleSection[] {
  const t = useTranslations('nav');
  const sets = usePermissionSets();
  const features = useFeatures();
  const venue = useVenueWords();
  const { isEdge } = useEdgeMode();

  return SECTIONS.map((s) => {
    const groups = s.groups
      .map((g) => ({
        key: g.key,
        title: t(`groups.${g.key}`),
        pages: g.pages
          .filter((pg) => {
            const owner = NAV_ITEMS.find((i) => i.key === pg.navKey);
            if (!owner) return false;
            const held = owner.scope === 'restaurant' ? sets.restaurant : sets.branch;
            const allowed =
              owner.anyOf.length === 0 || owner.anyOf.some((perm) => held.includes(perm));
            return allowed && features.has(owner.feature) && features.has(pg.feature);
          })
          .map<VisiblePage>((pg) => {
            const edgeOk =
              EDGE_ALLOWED_NAV_KEYS.has(pg.navKey) &&
              (pg.navKey !== 'settings' || EDGE_SETTINGS_PAGES.has(pg.id));
            return {
              ...pg,
              section: s.key,
              group: g.key,
              title: pg.label === 'tables' ? t(venue.navKey) : t(pg.label),
              needsCloud: isEdge && !edgeOk,
            };
          }),
      }))
      .filter((g) => g.pages.length > 0);
    const first = groups.flatMap((g) => g.pages).find((pg) => !pg.needsCloud);
    return {
      key: s.key,
      icon: s.icon,
      color: s.color,
      title: t(`sections.${s.key}`),
      groups,
      firstHref: first?.href ?? null,
    };
  }).filter((s) => s.groups.length > 0);
}

/** True when `page` is the screen at this pathname (+ ?tab= for Settings). */
export function matchesPage(page: PageDef, pathname: string, tab: string | null): boolean {
  const [path, query] = page.href.split('?');
  if (path === '/settings') {
    const want = query ? new URLSearchParams(query).get('tab') : null;
    if (pathname !== '/settings') return false;
    const isMoneyTab = tab === 'payments' || tab === 'fiscal';
    return want ? tab === want : !isMoneyTab;
  }
  return pathname === path || pathname.startsWith(`${path}/`);
}

/** The page and section for the current route (longest match wins). */
export function useActivePage(): { section: SectionKey | null; pageId: string | null } {
  const pathname = usePathname();
  const tab = useSearchParams().get('tab');
  let best: { len: number; page: (typeof ALL_PAGES)[number] | null } = { len: -1, page: null };
  for (const pg of ALL_PAGES) {
    if (matchesPage(pg, pathname, tab) && pg.href.length > best.len) {
      best = { len: pg.href.length, page: pg };
    }
  }
  return { section: best.page?.section ?? null, pageId: best.page?.id ?? null };
}
