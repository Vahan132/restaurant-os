'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useRef, useState, type FormEvent } from 'react';

import { Icon } from '@/components/ui/icons';
import { getErrorMessage } from '@/lib/api-error';
import {
  useAssistantChat,
  useAssistantSettings,
  useAssistantStatus,
  useAssistantStore,
  useConfirmChange,
  useConversations,
  useDeclineChange,
  useDeleteConversation,
  useOpenConversation,
  useSaveAssistantSettings,
  type Bubble,
} from '@/lib/assistant/use-assistant';
import { usePermission } from '@/lib/auth/use-permission';
import { PERMISSIONS } from '@/lib/permissions';
import { useAuthStore } from '@/stores/auth';
import { useActiveBranchStore } from '@/stores/active-branch';

const SUGGESTIONS = ['today', 'lowStock', 'bookings', 'topWeek', 'addMenu'] as const;
const SUGGESTION_ICON = {
  today: 'chart',
  lowStock: 'box',
  bookings: 'calendar',
  topWeek: 'tag',
  addMenu: 'book',
} as const;
/** Tools with a friendly name in messages `assistant.tool.*`. */
const NAMED_TOOLS = new Set([
  'get_today',
  'get_sales_summary',
  'get_sales_over_time',
  'get_top_dishes',
  'list_open_orders',
  'get_check',
  'list_low_stock',
  'search_stock',
  'find_dishes',
  'list_reservations',
  'list_tables',
  'list_staff_pins',
  'list_menu_categories',
  'find_actions',
  'describe_action',
  'run_read_action',
]);

/**
 * AI-2/AI-4 — the admin's AI assistant panel. It talks to /assistant/*, which
 * reads through the restaurant MCP tools as this user and stops at every change
 * for a Confirm card. Chats are saved on the server per user and branch.
 */
export function AssistantPanel() {
  const t = useTranslations('assistant');
  const locale = useLocale();
  const status = useAssistantStatus();
  const branchId = useActiveBranchStore((s) => s.activeBranchId);
  const user = useAuthStore((s) => s.user);
  const store = useAssistantStore();
  const chat = useAssistantChat();
  const confirm = useConfirmChange();
  const decline = useDeclineChange();
  const [text, setText] = useState('');
  const bodyRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const busy = chat.isPending || confirm.isPending || decline.isPending;
  const conv = store.conversation;
  const bubbles = conv?.bubbles ?? [];
  const waiting = conv?.waiting ?? false;

  // A chat belongs to one branch.
  useEffect(() => {
    if (branchId !== store.branchId) store.reset(branchId);
  }, [branchId, store]);

  // Ctrl/⌘ J toggles the panel.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'j' && status.data) {
        e.preventDefault();
        useAssistantStore.getState().setOpen(!useAssistantStore.getState().open);
      }
      if (e.key === 'Escape' && useAssistantStore.getState().open)
        useAssistantStore.getState().setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [status.data]);

  useEffect(() => {
    if (store.open && store.view === 'chat') setTimeout(() => inputRef.current?.focus(), 250);
  }, [store.open, store.view]);

  useEffect(() => {
    bodyRef.current?.scrollTo({ top: bodyRef.current.scrollHeight, behavior: 'smooth' });
  }, [bubbles.length, busy, store.sending]);

  if (!store.open || !status.data) return null;

  async function send(raw: string) {
    const q = raw.trim();
    if (!q || busy || waiting) return;
    setText('');
    store.setSending(q);
    try {
      const view = await chat.mutateAsync({ conversationId: conv?.id, message: q, locale });
      store.show(view);
    } catch (err) {
      store.setError(getErrorMessage(err));
      setText(q);
    }
  }

  async function onConfirm(id: string) {
    try {
      store.show(await confirm.mutateAsync({ id, locale }));
    } catch (err) {
      store.setError(getErrorMessage(err));
    }
  }

  async function onDecline(id: string) {
    try {
      store.show(await decline.mutateAsync(id));
    } catch (err) {
      store.setError(getErrorMessage(err));
    }
  }

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    void send(text);
  };

  const s = status.data;
  const firstName = user?.fullName?.split(' ')[0] ?? '';
  const headerButton =
    'grid h-9 w-9 place-items-center rounded-lg text-ink-muted hover:bg-canvas hover:text-ink disabled:opacity-50';

  return (
    <aside
      aria-label={t('title')}
      className="fixed bottom-0 right-0 top-[60px] z-40 flex w-full flex-col border-l border-line bg-white shadow-[-16px_0_40px_-18px_rgba(21,19,15,.35)] sm:w-[400px]"
    >
      <div className="flex items-center gap-2 border-b border-line bg-gradient-to-r from-violet-50 to-white px-4 py-3">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-violet-600 text-white">
          <Icon name="spark" size={18} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-display text-base font-extrabold text-ink">{t('title')}</p>
          <p className="truncate text-xs text-ink-muted">
            {store.view === 'chat' && conv
              ? conv.title
              : s.provider && s.model
                ? `${s.provider} · ${s.model}`
                : t('subtitle')}
          </p>
        </div>
        {s.available && (
          <>
            <button
              type="button"
              onClick={() => store.reset(branchId)}
              disabled={busy}
              aria-label={t('newChat')}
              title={t('newChat')}
              className="rounded-lg border border-line px-2.5 py-1 text-xs font-semibold text-ink-muted hover:text-ink disabled:opacity-50"
            >
              {t('newChat')}
            </button>
            <button
              type="button"
              onClick={() => store.setView(store.view === 'history' ? 'chat' : 'history')}
              aria-label={t('history.title')}
              title={t('history.title')}
              aria-pressed={store.view === 'history'}
              className={`${headerButton} ${store.view === 'history' ? 'bg-violet-50 text-violet-700' : ''}`}
            >
              <Icon name="folder" size={17} />
            </button>
            <button
              type="button"
              onClick={() => store.setView(store.view === 'settings' ? 'chat' : 'settings')}
              aria-label={t('settings.title')}
              title={t('settings.title')}
              aria-pressed={store.view === 'settings'}
              className={`${headerButton} ${store.view === 'settings' ? 'bg-violet-50 text-violet-700' : ''}`}
            >
              <Icon name="gear" size={17} />
            </button>
          </>
        )}
        <button
          type="button"
          onClick={() => store.setOpen(false)}
          aria-label={t('close')}
          className={headerButton}
        >
          <Icon name="x" size={18} />
        </button>
      </div>

      {store.view === 'history' && s.available ? (
        <HistoryView />
      ) : store.view === 'settings' && s.available ? (
        <SettingsView />
      ) : (
        <>
          <div ref={bodyRef} className="flex-1 space-y-3 overflow-y-auto p-4" aria-live="polite">
            {!s.available ? (
              <p className="rounded-xl bg-canvas p-4 text-sm text-ink-muted">
                {t(`unavailable.${s.reason ?? 'PLATFORM_OFF'}`, { limit: s.limit })}
              </p>
            ) : bubbles.length === 0 && !store.sending ? (
              <div className="space-y-4">
                <p className="font-display text-xl font-extrabold leading-snug text-ink">
                  {t('hello', { name: firstName || 'empty' })}
                </p>
                <p className="text-sm text-ink-muted">{t('intro')}</p>
                <div className="grid gap-2">
                  {SUGGESTIONS.map((k) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => void send(t(`suggest.${k}`))}
                      className="flex items-center gap-2.5 rounded-xl border border-line px-3 py-2.5 text-left text-sm text-ink transition hover:translate-x-0.5 hover:border-violet-400"
                    >
                      <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-violet-50 text-violet-700">
                        <Icon name={SUGGESTION_ICON[k]} size={14} />
                      </span>
                      {t(`suggest.${k}`)}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              bubbles.map((b, i) => (
                <BubbleView key={i} b={b} busy={busy} onConfirm={onConfirm} onDecline={onDecline} />
              ))
            )}
            {store.sending && <BubbleView b={{ kind: 'user', text: store.sending }} busy />}
            {store.error && <BubbleView b={{ kind: 'error', text: store.error }} busy />}
            {busy && (
              <div
                className="inline-flex gap-1 rounded-2xl rounded-tl-md bg-canvas px-3 py-3"
                aria-label={t('thinking')}
              >
                {[0, 1, 2].map((d) => (
                  <span
                    key={d}
                    className="h-1.5 w-1.5 animate-bounce rounded-full bg-violet-500"
                    style={{ animationDelay: `${d * 120}ms` }}
                  />
                ))}
              </div>
            )}
          </div>

          <div className="border-t border-line p-3">
            <form
              onSubmit={onSubmit}
              className="flex items-end gap-2 rounded-xl border border-line-strong p-1.5 pl-3 focus-within:border-violet-500 focus-within:ring-4 focus-within:ring-violet-100"
            >
              <textarea
                ref={inputRef}
                rows={1}
                value={text}
                maxLength={4000}
                disabled={!s.available || waiting}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void send(text);
                  }
                }}
                placeholder={waiting ? t('confirmFirst') : t('placeholder')}
                aria-label={t('placeholder')}
                className="max-h-32 min-h-[36px] flex-1 resize-none bg-transparent py-1.5 text-base text-ink outline-none placeholder:text-ink-faint disabled:opacity-60 sm:text-sm"
              />
              <button
                type="submit"
                disabled={!text.trim() || busy || waiting || !s.available}
                aria-label={t('send')}
                className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-violet-600 text-white disabled:opacity-40"
              >
                <Icon name="send" size={16} strokeWidth={2.2} />
              </button>
            </form>
            <p className="mt-1.5 text-[11px] text-ink-faint">
              {t('footer', { used: conv?.used ?? s.used, limit: conv?.limit ?? s.limit })}
            </p>
          </div>
        </>
      )}
    </aside>
  );
}

/** AI-4 — my saved chats in this branch. */
function HistoryView() {
  const t = useTranslations('assistant');
  const locale = useLocale();
  const store = useAssistantStore();
  const list = useConversations(true);
  const open = useOpenConversation();
  const remove = useDeleteConversation();
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const fmt = new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });

  async function onOpen(id: string) {
    try {
      store.show(await open.mutateAsync(id));
    } catch (err) {
      store.setError(getErrorMessage(err));
      store.setView('chat');
    }
  }

  async function onDelete(id: string) {
    setConfirmId(null);
    await remove.mutateAsync(id).catch(() => undefined);
    if (store.conversation?.id === id) store.show(null);
  }

  const rows = Array.isArray(list.data) ? list.data : [];
  return (
    <div className="flex-1 overflow-y-auto p-4">
      <p className="mb-3 font-display text-lg font-extrabold text-ink">{t('history.title')}</p>
      {list.isLoading ? (
        <p className="text-sm text-ink-muted">{t('thinking')}</p>
      ) : rows.length === 0 ? (
        <p className="rounded-xl bg-canvas p-4 text-sm text-ink-muted">{t('history.empty')}</p>
      ) : (
        <ul className="space-y-1.5">
          {rows.map((c) => (
            <li
              key={c.id}
              className={`group flex items-center gap-2 rounded-xl border px-3 py-2 ${
                store.conversation?.id === c.id ? 'border-violet-400 bg-violet-50/60' : 'border-line'
              }`}
            >
              <button
                type="button"
                onClick={() => void onOpen(c.id)}
                disabled={open.isPending}
                className="min-w-0 flex-1 text-left"
              >
                <span className="block truncate text-sm font-semibold text-ink">{c.title}</span>
                <span className="block text-[11px] text-ink-faint">
                  {fmt.format(new Date(c.updatedAt))}
                </span>
              </button>
              {confirmId === c.id ? (
                <span className="flex gap-1">
                  <button
                    type="button"
                    onClick={() => void onDelete(c.id)}
                    className="rounded-lg bg-red-600 px-2 py-1 text-xs font-semibold text-white"
                  >
                    {t('history.delete')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmId(null)}
                    className="rounded-lg border border-line px-2 py-1 text-xs font-semibold text-ink-muted"
                  >
                    {t('cancel')}
                  </button>
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmId(c.id)}
                  aria-label={t('history.delete')}
                  title={t('history.delete')}
                  className="grid h-8 w-8 place-items-center rounded-lg text-ink-faint hover:bg-red-50 hover:text-red-700"
                >
                  <Icon name="trash" size={15} />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      <p className="mt-4 text-[11px] text-ink-faint">{t('history.note')}</p>
    </div>
  );
}

/** AI-4 — the account's sensitive-actions switch (owner changes it, everyone sees it). */
function SettingsView() {
  const t = useTranslations('assistant');
  const locale = useLocale();
  const canChange = usePermission(PERMISSIONS.ROLE_MANAGE, 'restaurant');
  const settings = useAssistantSettings(true);
  const save = useSaveAssistantSettings();
  const [ack, setAck] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const on = settings.data?.sensitiveActions ?? false;

  async function toggle(next: boolean) {
    setError(null);
    try {
      await save.mutateAsync({ sensitiveActions: next, ...(next ? { acknowledge: true } : {}) });
      setAck(false);
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }

  return (
    <div className="flex-1 space-y-4 overflow-y-auto p-4">
      <p className="font-display text-lg font-extrabold text-ink">{t('settings.title')}</p>
      <div
        className={`rounded-xl border-2 p-3 ${on ? 'border-red-300 bg-red-50/60' : 'border-line'}`}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="font-semibold text-ink">{t('settings.sensitive')}</p>
            <p className="mt-0.5 text-xs font-semibold uppercase tracking-wide text-ink-faint">
              {on ? t('settings.on') : t('settings.off')}
            </p>
          </div>
          <Icon name="key" size={18} />
        </div>
        <p className="mt-2 text-sm text-ink-muted">{t('settings.sensitiveHelp')}</p>
        {settings.data?.changedAt && (
          <p className="mt-2 text-[11px] text-ink-faint">
            {t('settings.changed', {
              date: new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(
                new Date(settings.data.changedAt),
              ),
            })}
          </p>
        )}
        {!canChange ? (
          <p className="mt-3 rounded-lg bg-canvas px-3 py-2 text-xs text-ink-muted">
            {t('settings.ownerOnly')}
          </p>
        ) : on ? (
          <button
            type="button"
            onClick={() => void toggle(false)}
            disabled={save.isPending}
            className="mt-3 rounded-lg bg-ink px-3.5 py-1.5 text-sm font-semibold text-white disabled:opacity-50"
          >
            {t('settings.turnOff')}
          </button>
        ) : (
          <div className="mt-3 space-y-2">
            <label className="flex items-start gap-2 text-sm text-ink">
              <input
                type="checkbox"
                checked={ack}
                onChange={(e) => setAck(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-red-600"
              />
              <span>{t('settings.acknowledge')}</span>
            </label>
            <button
              type="button"
              onClick={() => void toggle(true)}
              disabled={!ack || save.isPending}
              className="rounded-lg bg-red-600 px-3.5 py-1.5 text-sm font-semibold text-white disabled:opacity-40"
            >
              {t('settings.turnOn')}
            </button>
          </div>
        )}
        {error && <p className="mt-2 text-sm text-red-700">{error}</p>}
      </div>
    </div>
  );
}

function BubbleView({
  b,
  busy,
  onConfirm,
  onDecline,
}: {
  b: Bubble;
  busy: boolean;
  onConfirm?: (id: string) => void;
  onDecline?: (id: string) => void;
}) {
  const t = useTranslations('assistant');
  if (b.kind === 'user') {
    return (
      <p className="ml-auto max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-md bg-brand px-3 py-2 text-sm text-white">
        {b.text}
      </p>
    );
  }
  if (b.kind === 'error') {
    return (
      <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
        {b.text}
      </p>
    );
  }
  if (b.kind === 'assistant') {
    return (
      <div className="max-w-[92%] space-y-1.5">
        {b.activity.length > 0 && (
          <p className="text-[11px] text-ink-faint">
            {t('lookedAt', {
              list: [...new Set(b.activity)]
                .map((a) => (NAMED_TOOLS.has(a) ? t(`tool.${a}`) : a))
                .join(', '),
            })}
          </p>
        )}
        {b.text && (
          <p className="whitespace-pre-wrap rounded-2xl rounded-tl-md bg-canvas px-3 py-2 text-sm text-ink">
            {b.text}
          </p>
        )}
      </div>
    );
  }
  const { change, state } = b;
  const danger = change.sensitive;
  return (
    <div
      className={`rounded-xl border-2 p-3 ${
        danger ? 'border-red-300 bg-red-50/70' : 'border-violet-200 bg-violet-50/60'
      }`}
    >
      <p
        className={`flex items-center gap-2 text-xs font-semibold ${danger ? 'text-red-800' : 'text-violet-800'}`}
      >
        <Icon name={danger ? 'key' : 'check'} size={13} />
        {danger ? t('sensitiveLabel') : t('changeLabel')}
      </p>
      <p className="mt-1 font-semibold text-ink">{change.title}</p>
      <ul className="mt-1 max-h-64 space-y-0.5 overflow-y-auto text-sm text-ink-muted">
        {change.details.map((d, i) => (
          <li key={i}>{d}</li>
        ))}
      </ul>
      {state === 'waiting' && onConfirm && onDecline ? (
        <div className="mt-3 flex gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => onConfirm(change.id)}
            className={`rounded-lg px-3.5 py-1.5 text-sm font-semibold text-white disabled:opacity-50 ${
              danger ? 'bg-red-600' : 'bg-violet-600'
            }`}
          >
            {t('confirm')}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => onDecline(change.id)}
            className="rounded-lg border border-line-strong bg-white px-3.5 py-1.5 text-sm font-semibold text-ink disabled:opacity-50"
          >
            {t('cancel')}
          </button>
        </div>
      ) : (
        <p
          className={`mt-2 text-sm font-semibold ${
            state === 'done'
              ? 'text-green-700'
              : state === 'failed'
                ? 'text-red-700'
                : 'text-ink-muted'
          }`}
        >
          {t(`changeState.${state === 'waiting' ? 'declined' : state}`)}
          {b.note ? ` · ${b.note.slice(0, 200)}` : ''}
        </p>
      )}
    </div>
  );
}

/** Top bar button: opens the panel (only when the assistant can be offered). */
export function AssistantButton() {
  const t = useTranslations('assistant');
  const status = useAssistantStatus();
  const open = useAssistantStore((s) => s.open);
  const setOpen = useAssistantStore((s) => s.setOpen);
  const s = status.data;
  // Hidden unless the account has the feature and the platform has set it up.
  if (!s || (!s.available && s.reason !== 'LIMIT_REACHED')) return null;
  return (
    <button
      type="button"
      onClick={() => setOpen(!open)}
      aria-expanded={open}
      aria-label={t('title')}
      title={`${t('title')} (Ctrl J)`}
      className={`ai-glow grid h-10 w-10 shrink-0 place-items-center rounded-xl text-violet-600 ${open ? 'ring-2 ring-violet-300' : ''}`}
    >
      <Icon name="spark" size={19} />
    </button>
  );
}
