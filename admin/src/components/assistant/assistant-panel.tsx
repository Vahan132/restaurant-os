'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useRef, useState, type FormEvent } from 'react';

import { Icon } from '@/components/ui/icons';
import { getErrorMessage } from '@/lib/api-error';
import {
  useAssistantChat,
  useAssistantStatus,
  useAssistantStore,
  useConfirmChange,
  useDeclineChange,
  type Bubble,
  type ChatMessage,
} from '@/lib/assistant/use-assistant';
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

/** The panel's text answer from one turn's new messages. */
function lastAnswer(msgs: ChatMessage[]): string | null {
  for (let i = msgs.length - 1; i >= 0; i--) {
    const m = msgs[i];
    if (m?.role === 'assistant' && m.content?.trim()) return m.content;
  }
  return null;
}

/**
 * AI-2 — the admin's AI assistant panel. It talks to /assistant/*, which reads
 * through the restaurant MCP tools as this user and stops at every change for
 * a Confirm card. Conversations live in memory only and restart per branch.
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
  const waiting = store.bubbles.some((b) => b.kind === 'change' && b.state === 'waiting');

  // A conversation belongs to one branch.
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
    if (store.open) setTimeout(() => inputRef.current?.focus(), 250);
  }, [store.open]);

  useEffect(() => {
    bodyRef.current?.scrollTo({ top: bodyRef.current.scrollHeight, behavior: 'smooth' });
  }, [store.bubbles.length, busy]);

  if (!store.open || !status.data) return null;

  /** Send the history to the server and show what comes back. */
  async function run(history: ChatMessage[]) {
    try {
      const res = await chat.mutateAsync({ messages: history, locale });
      const bubbles: Bubble[] = [];
      const answer = res.reply ?? lastAnswer(res.messages);
      if (answer) bubbles.push({ kind: 'assistant', text: answer, activity: res.activity });
      else if (res.activity.length)
        bubbles.push({ kind: 'assistant', text: '', activity: res.activity });
      if (res.pending) bubbles.push({ kind: 'change', change: res.pending, state: 'waiting' });
      store.append(res.messages, bubbles);
    } catch (err) {
      store.append([], [{ kind: 'error', text: getErrorMessage(err) }]);
    }
  }

  async function send(raw: string) {
    const q = raw.trim();
    if (!q || busy || waiting) return;
    setText('');
    const msg: ChatMessage = { role: 'user', content: q };
    store.append([msg], [{ kind: 'user', text: q }]);
    await run([...useAssistantStore.getState().history]);
  }

  async function onConfirm(id: string) {
    try {
      const r = await confirm.mutateAsync(id);
      store.updateChange(id, {
        state: r.ok ? 'done' : 'failed',
        note: r.ok ? undefined : r.result,
      });
      store.append([{ role: 'tool', tool_call_id: r.toolCallId, content: r.result }], []);
    } catch (err) {
      store.updateChange(id, { state: 'failed', note: getErrorMessage(err) });
      const change = store.bubbles.find((b) => b.kind === 'change' && b.change.id === id);
      const callId = change && change.kind === 'change' ? change.change.toolCallId : null;
      if (callId) {
        store.append(
          [
            {
              role: 'tool',
              tool_call_id: callId,
              content: JSON.stringify({ error: getErrorMessage(err) }),
            },
          ],
          [],
        );
      }
    }
    await run([...useAssistantStore.getState().history]);
  }

  async function onDecline(id: string, toolCallId: string) {
    store.updateChange(id, { state: 'declined' });
    decline.mutate(id);
    store.append(
      [
        {
          role: 'tool',
          tool_call_id: toolCallId,
          content: JSON.stringify({
            declined: true,
            note: 'The user pressed Cancel. Do not retry unless they ask.',
          }),
        },
      ],
      [],
    );
    await run([...useAssistantStore.getState().history]);
  }

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    void send(text);
  };

  const s = status.data;
  const firstName = user?.fullName?.split(' ')[0] ?? '';

  return (
    <aside
      aria-label={t('title')}
      className="fixed bottom-0 right-0 top-[60px] z-40 flex w-full flex-col border-l border-line bg-white shadow-[-16px_0_40px_-18px_rgba(21,19,15,.35)] sm:w-[400px]"
    >
      <div className="flex items-center gap-3 border-b border-line bg-gradient-to-r from-violet-50 to-white px-4 py-3">
        <span className="grid h-9 w-9 place-items-center rounded-xl bg-violet-600 text-white">
          <Icon name="spark" size={18} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-display text-base font-extrabold text-ink">{t('title')}</p>
          <p className="truncate text-xs text-ink-muted">
            {s.provider && s.model ? `${s.provider} · ${s.model}` : t('subtitle')}
          </p>
        </div>
        {store.bubbles.length > 0 && (
          <button
            type="button"
            onClick={() => store.reset(branchId)}
            disabled={busy}
            className="rounded-lg border border-line px-2.5 py-1 text-xs font-semibold text-ink-muted hover:text-ink disabled:opacity-50"
          >
            {t('newChat')}
          </button>
        )}
        <button
          type="button"
          onClick={() => store.setOpen(false)}
          aria-label={t('close')}
          className="grid h-9 w-9 place-items-center rounded-lg text-ink-muted hover:bg-canvas hover:text-ink"
        >
          <Icon name="x" size={18} />
        </button>
      </div>

      <div ref={bodyRef} className="flex-1 space-y-3 overflow-y-auto p-4" aria-live="polite">
        {!s.available ? (
          <p className="rounded-xl bg-canvas p-4 text-sm text-ink-muted">
            {t(`unavailable.${s.reason ?? 'PLATFORM_OFF'}`, { limit: s.limit })}
          </p>
        ) : store.bubbles.length === 0 ? (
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
          store.bubbles.map((b, i) => (
            <BubbleView key={i} b={b} busy={busy} onConfirm={onConfirm} onDecline={onDecline} />
          ))
        )}
        {chat.isPending && (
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
          {t('footer', { used: s.used, limit: s.limit })}
        </p>
      </div>
    </aside>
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
  onConfirm: (id: string) => void;
  onDecline: (id: string, toolCallId: string) => void;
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
  return (
    <div className="rounded-xl border-2 border-violet-200 bg-violet-50/60 p-3">
      <p className="flex items-center gap-2 text-xs font-semibold text-violet-800">
        <Icon name="check" size={13} />
        {t('changeLabel')}
      </p>
      <p className="mt-1 font-semibold text-ink">{change.title}</p>
      <ul className="mt-1 space-y-0.5 text-sm text-ink-muted">
        {change.details.map((d) => (
          <li key={d}>{d}</li>
        ))}
      </ul>
      {state === 'waiting' ? (
        <div className="mt-3 flex gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => onConfirm(change.id)}
            className="rounded-lg bg-violet-600 px-3.5 py-1.5 text-sm font-semibold text-white disabled:opacity-50"
          >
            {t('confirm')}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => onDecline(change.id, change.toolCallId)}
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
          {t(`changeState.${state}`)}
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
      className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl text-violet-600 hover:bg-violet-50 ${open ? 'bg-violet-50' : ''}`}
    >
      <Icon name="spark" size={19} />
    </button>
  );
}
