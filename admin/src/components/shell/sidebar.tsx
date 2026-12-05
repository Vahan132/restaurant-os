'use client';

import { useTranslations } from 'next-intl';
import brandLogo from '@/assets/brand/logo-horizontal.svg';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect } from 'react';

import { NAV_ITEMS, EDGE_ALLOWED_NAV_KEYS } from '@/components/shell/nav-config';
import { useEdgeMode } from '@/lib/edge/use-edge-mode';
import { useAnyPermission } from '@/lib/auth/use-permission';
import { useFeatures } from '@/lib/features/use-features';
import { useVenueWords } from '@/lib/features/venue';
import { useMobileNavStore } from '@/stores/mobile-nav';

function NavLink({
  href,
  label,
  nested = false,
}: {
  href: string;
  label: string;
  nested?: boolean;
}) {
  const pathname = usePathname();
  const active = href === '/' ? pathname === '/' : pathname.startsWith(href);

  return (
    <Link
      href={href}
      className={`block rounded-md py-2 text-sm font-medium transition-colors ${
        nested ? 'px-3 pl-5' : 'px-3'
      } ${active ? 'bg-brand text-brand-fg' : 'text-gray-700 hover:bg-gray-100'}`}
    >
      {label}
    </Link>
  );
}

function GatedNavLink({ item }: { item: (typeof NAV_ITEMS)[number] }) {
  const t = useTranslations('nav');
  const allowed = useAnyPermission(item.anyOf, item.scope ?? 'branch');
  const features = useFeatures();
  const venue = useVenueWords();
  if (!allowed || !features.has(item.feature)) return null;
  // BIZTYPE-1: "Tables" reads "Rooms & stations" for entertainment venues.
  const label = item.key === 'tables' ? t(venue.navKey) : t(item.key);

  // Section with sub-navigation (e.g. Inventory).
  if (item.children && item.children.length > 0) {
    return (
      <div className="mt-2 space-y-1">
        <p className="px-3 pt-1 text-xs font-semibold uppercase tracking-wide text-gray-400">
          {t(item.key)}
        </p>
        {item.children
          .filter((child) => features.has(child.feature))
          .map((child) => (
            <NavLink key={child.href} href={child.href} label={t(child.key)} nested />
          ))}
      </div>
    );
  }

  return <NavLink href={item.href} label={label} />;
}

export function Sidebar() {
  const t = useTranslations('common');
  // On an EDGE hub, show only the operational-only surface.
  const { isEdge } = useEdgeMode();
  const items = NAV_ITEMS.filter((item) => !isEdge || EDGE_ALLOWED_NAV_KEYS.has(item.key));
  const pathname = usePathname();
  const mobileOpen = useMobileNavStore((s) => s.open);
  const setMobileOpen = useMobileNavStore((s) => s.setOpen);

  // Close the off-canvas menu after navigating.
  useEffect(() => {
    setMobileOpen(false);
  }, [pathname, setMobileOpen]);

  // Escape closes the off-canvas menu.
  useEffect(() => {
    if (!mobileOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mobileOpen, setMobileOpen]);

  const content = (
    <>
      <div className="flex h-14 shrink-0 items-center justify-between border-b border-gray-200 px-4 text-lg font-semibold">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={brandLogo.src} alt={t('appName')} className="h-7 w-auto" />
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="rounded-md p-1.5 text-xl leading-none text-gray-500 hover:bg-gray-100 md:hidden"
          aria-label="Close menu"
        >
          ×
        </button>
      </div>
      <nav className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto p-3">
        {items.map((item) => (
          <GatedNavLink key={item.href} item={item} />
        ))}
      </nav>
    </>
  );

  return (
    <>
      <aside className="hidden h-full w-60 shrink-0 flex-col border-r border-gray-200 bg-white md:flex">
        {content}
      </aside>

      {/* Off-canvas version for phones / small tablets. */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 md:hidden">
          <div
            className="absolute inset-0 bg-black/30"
            onClick={() => setMobileOpen(false)}
            aria-hidden
          />
          <aside className="relative flex h-[100dvh] w-72 max-w-[85vw] flex-col bg-white shadow-xl">
            {content}
          </aside>
        </div>
      )}
    </>
  );
}
