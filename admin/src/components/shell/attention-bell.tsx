'use client';

import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

import { Icon } from '@/components/ui/icons';
import { useAttention } from '@/lib/dashboard/use-attention';

/** HOME-2 — the top bar's bell: the Home "Needs attention" list, from any page. */
export function AttentionBell() {
  const t = useTranslations('home');
  const { items } = useAttention();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const pathname = usePathname();

  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    const onClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onClick);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onClick);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div className="relative shrink-0" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={t('bellLabel', { count: items.length })}
        className="relative grid h-10 w-10 place-items-center rounded-xl text-ink-muted hover:bg-canvas hover:text-ink"
      >
        <Icon name="bell" size={19} />
        {items.length > 0 && (
          <span className="absolute right-1 top-1 grid h-4 min-w-4 place-items-center rounded-full bg-red-600 px-1 text-[10.5px] font-bold text-white">
            {items.length}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label={t('needsAttention')}
          className="absolute right-0 z-50 mt-2 w-[min(370px,calc(100vw-24px))] overflow-hidden rounded-2xl border border-line bg-white shadow-pop"
        >
          <div className="flex items-center justify-between border-b border-line px-4 py-3">
            <p className="font-semibold text-ink">
              {t('needsAttention')} · {items.length}
            </p>
            <Link href="/" className="text-xs font-semibold text-brand hover:underline">
              {t('seeHome')}
            </Link>
          </div>
          {items.length === 0 ? (
            <p className="px-4 py-4 text-sm text-ink-muted">{t('nothingWaiting')}</p>
          ) : (
            <ul className="max-h-[70vh] overflow-y-auto">
              {items.map((a) => (
                <li key={a.id}>
                  <Link
                    href={a.href}
                    className="flex items-center gap-3 border-b border-line px-4 py-3 last:border-b-0 hover:bg-canvas"
                  >
                    <span
                      className="grid h-8 w-8 shrink-0 place-items-center rounded-lg"
                      style={{
                        color: a.color,
                        background: `color-mix(in srgb, ${a.color} 13%, white)`,
                      }}
                    >
                      <Icon name={a.icon} size={15} />
                    </span>
                    <span className="min-w-0">
                      <span className="block text-sm font-semibold text-ink">{a.title}</span>
                      <span className="block truncate text-xs text-ink-muted">{a.detail}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
