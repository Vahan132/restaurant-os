'use client';

import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { create } from 'zustand';

import { useNavSections } from '@/components/shell/nav-sections';
import { Icon } from '@/components/ui/icons';
import { usePinsStore } from '@/stores/pins';

interface PaletteState {
  open: boolean;
  setOpen: (open: boolean) => void;
}

export const usePaletteStore = create<PaletteState>((set) => ({
  open: false,
  setOpen: (open) => set({ open }),
}));

/**
 * NAV-2 — Ctrl/⌘ K: jump to any page you may open, by its name, its group or
 * its section. Pins can be set from here too. (Records — dishes, stock items,
 * orders — come in a later step.)
 */
export function CommandPalette() {
  const t = useTranslations('nav');
  const router = useRouter();
  const open = usePaletteStore((s) => s.open);
  const setOpen = usePaletteStore((s) => s.setOpen);
  const sections = useNavSections();
  const pins = usePinsStore((s) => s.pins);
  const togglePin = usePinsStore((s) => s.toggle);
  const [q, setQ] = useState('');
  const [hi, setHi] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  // Global shortcut.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen(!usePaletteStore.getState().open);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [setOpen]);

  useEffect(() => {
    if (open) {
      setQ('');
      setHi(0);
      setTimeout(() => inputRef.current?.focus(), 0);
    }
  }, [open]);

  const hits = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return sections.flatMap((s) =>
      s.groups.flatMap((g) =>
        g.pages
          .filter((pg) => !pg.needsCloud)
          .filter(
            (pg) => !needle || `${pg.title} ${g.title} ${s.title}`.toLowerCase().includes(needle),
          )
          .map((pg) => ({ ...pg, sectionTitle: s.title, groupTitle: g.title, color: s.color })),
      ),
    );
  }, [q, sections]);

  if (!open) return null;

  const go = (i: number) => {
    const hit = hits[i];
    if (!hit) return;
    setOpen(false);
    router.push(hit.href);
  };

  return (
    <div className="fixed inset-0 z-[60]">
      <div className="absolute inset-0 bg-ink/30" onClick={() => setOpen(false)} aria-hidden />
      <div
        role="dialog"
        aria-label={t('searchLabel')}
        className="absolute left-1/2 top-[10vh] flex max-h-[76vh] w-[min(640px,calc(100vw-24px))] -translate-x-1/2 flex-col overflow-hidden rounded-2xl border border-line bg-white shadow-pop"
      >
        <div className="flex items-center gap-2.5 border-b border-line px-3.5 py-3 text-ink-faint">
          <Icon name="search" size={18} />
          <input
            ref={inputRef}
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setHi(0);
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                e.preventDefault();
                setHi((h) =>
                  Math.max(0, Math.min(hits.length - 1, h + (e.key === 'ArrowDown' ? 1 : -1))),
                );
              } else if (e.key === 'Enter') {
                e.preventDefault();
                go(hi);
              } else if (e.key === 'Escape') {
                setOpen(false);
              }
            }}
            placeholder={t('searchPlaceholder')}
            aria-label={t('searchLabel')}
            className="min-w-0 flex-1 bg-transparent text-base text-ink outline-none placeholder:text-ink-faint"
          />
          <kbd className="rounded-md border border-line px-1.5 font-mono text-[11px] text-ink-faint">
            Esc
          </kbd>
        </div>

        <div className="overflow-y-auto p-1.5" role="listbox">
          {hits.length === 0 && (
            <p className="px-3 py-3 text-sm text-ink-muted">{t('searchEmpty', { q })}</p>
          )}
          {hits.map((h, i) => {
            const pinned = pins.includes(h.id);
            return (
              <div
                key={h.id}
                role="option"
                aria-selected={i === hi}
                onMouseEnter={() => setHi(i)}
                className={`group flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm ${i === hi ? 'bg-canvas' : ''}`}
              >
                <button
                  type="button"
                  onClick={() => go(i)}
                  className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                >
                  <span
                    className="grid h-7 w-7 shrink-0 place-items-center rounded-lg"
                    style={{
                      color: h.color,
                      background: `color-mix(in srgb, ${h.color} 13%, white)`,
                    }}
                  >
                    <Icon name={h.icon} size={14} />
                  </span>
                  <span className="min-w-0 truncate font-medium text-ink">{h.title}</span>
                  <span className="ml-auto shrink-0 text-xs text-ink-faint">
                    {h.sectionTitle} · {h.groupTitle}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => togglePin(h.id)}
                  aria-label={pinned ? t('unpinPage') : t('pinPage')}
                  title={pinned ? t('unpinPage') : t('pinPage')}
                  className={`grid h-7 w-7 shrink-0 place-items-center rounded-md hover:bg-white ${
                    pinned ? 'text-brand' : 'text-ink-faint opacity-0 group-hover:opacity-100'
                  }`}
                >
                  <Icon name="pinned" size={14} strokeWidth={pinned ? 2.4 : 1.8} />
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
