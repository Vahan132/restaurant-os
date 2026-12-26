'use client';

import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

import brandMark from '@/assets/brand/logo-horizontal.svg';
import { LanguageSwitcher } from '@/components/i18n/language-switcher';
import { AssistantButton } from '@/components/assistant/assistant-panel';
import { AttentionBell } from '@/components/shell/attention-bell';
import { BranchSwitcher } from '@/components/shell/branch-switcher';
import { usePaletteStore } from '@/components/shell/command-palette';
import { Icon } from '@/components/ui/icons';
import { logout } from '@/lib/auth/auth-service';
import { useBranchContext } from '@/lib/branch/use-branch-context';
import { useEdgeMode } from '@/lib/edge/use-edge-mode';
import { useRestaurant } from '@/lib/restaurant/use-restaurant';
import { useAuthStore } from '@/stores/auth';

/** One stripe colour per branch, by its position in the user's list. */
const BRANCH_COLORS = ['#BE4D2B', '#2F6F5E', '#3B5BA9', '#B7791F', '#8A4F7D', '#5B5560'];

export function Topbar() {
  const t = useTranslations('auth');
  const tt = useTranslations('topbar');
  const tn = useTranslations('nav');
  const tc = useTranslations('common');
  const router = useRouter();
  const user = useAuthStore((s) => s.user);
  const { data: restaurant } = useRestaurant();
  const { accessibleBranches, activeBranchId } = useBranchContext();
  const { isEdge } = useEdgeMode();
  const openPalette = usePaletteStore((s) => s.setOpen);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  const branchIndex = Math.max(
    0,
    accessibleBranches.findIndex((b) => b.id === activeBranchId),
  );
  const stripe = BRANCH_COLORS[branchIndex % BRANCH_COLORS.length];

  useEffect(() => {
    if (!menuOpen) return;
    const onClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false);
    };
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, [menuOpen]);

  const onLogout = async () => {
    await logout();
    router.replace('/login');
  };

  const initials = (user?.fullName ?? '?')
    .split(' ')
    .map((w) => w.charAt(0))
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <header
      className="flex h-[60px] shrink-0 items-center gap-2 border-b-[3px] bg-white px-3 transition-colors lg:px-5"
      style={{ borderBottomColor: stripe }}
    >
      <Link href="/" className="flex min-w-0 shrink-0 items-center gap-2.5">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={brandMark.src} alt={tc('appName')} className="hidden h-6 w-auto sm:block" />
        <span className="hidden max-w-[11rem] truncate border-l border-line pl-2.5 text-xs font-medium text-ink-muted xl:block">
          {restaurant?.name}
        </span>
      </Link>

      <button
        type="button"
        onClick={() => openPalette(true)}
        aria-label={tn('searchLabel')}
        className="ml-1 flex h-10 min-w-0 flex-1 items-center gap-2 rounded-xl border border-line bg-canvas px-2.5 text-left text-sm text-ink-faint hover:border-line-strong sm:max-w-sm"
      >
        <Icon name="search" />
        <span className="hidden min-w-0 flex-1 truncate sm:block">{tn('searchPlaceholder')}</span>
        <kbd className="hidden rounded-md border border-line bg-white px-1.5 font-mono text-[11px] lg:block">
          Ctrl K
        </kbd>
      </button>

      <div className="flex-1" />

      {isEdge && (
        <span className="flex h-8 shrink-0 items-center gap-1.5 rounded-full bg-amber-100 px-2.5 text-xs font-semibold text-amber-900">
          <Icon name="cloudOff" size={14} />
          <span className="hidden sm:inline">{tn('onHub')}</span>
        </span>
      )}

      <BranchSwitcher />
      <div className="hidden sm:block">
        <LanguageSwitcher />
      </div>

      <AssistantButton />
      <AttentionBell />

      <div className="relative shrink-0" ref={menuRef}>
        <button
          type="button"
          onClick={() => setMenuOpen((o) => !o)}
          className="grid h-9 w-9 place-items-center rounded-full bg-ink text-xs font-bold text-white"
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          aria-label={user?.fullName ?? tt('userMenu')}
        >
          {initials}
        </button>

        {menuOpen && (
          <div
            role="menu"
            className="absolute right-0 z-50 mt-2 w-60 overflow-hidden rounded-xl border border-line bg-white shadow-pop"
          >
            <div className="border-b border-line px-3.5 py-3">
              <p className="truncate text-sm font-semibold text-ink">{user?.fullName}</p>
              <p className="truncate text-xs text-ink-muted">{restaurant?.name}</p>
            </div>
            <div className="border-b border-line px-3.5 py-2.5 sm:hidden">
              <LanguageSwitcher />
            </div>
            <button
              type="button"
              role="menuitem"
              onClick={onLogout}
              className="block w-full px-3.5 py-2.5 text-left text-sm text-ink hover:bg-canvas"
            >
              {t('logout')}
            </button>
          </div>
        )}
      </div>
    </header>
  );
}
