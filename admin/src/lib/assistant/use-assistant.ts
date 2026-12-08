'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { create } from 'zustand';

import { customInstance } from '@/api/mutator';
import { useEdgeMode } from '@/lib/edge/use-edge-mode';
import { useActiveBranchStore } from '@/stores/active-branch';
import { useAuthStore } from '@/stores/auth';

/** AI-2 — the OpenAI chat format subset the API accepts back. */
export type ChatMessage =
  | { role: 'user'; content: string }
  | {
      role: 'assistant';
      content: string | null;
      tool_calls?: {
        id: string;
        type: 'function';
        function: { name: string; arguments: string };
      }[];
    }
  | { role: 'tool'; tool_call_id: string; content: string };

export interface AssistantStatus {
  available: boolean;
  reason: 'FEATURE_OFF' | 'PLATFORM_OFF' | 'NO_KEY' | 'LIMIT_REACHED' | null;
  provider: string | null;
  model: string | null;
  used: number;
  limit: number;
}

export interface PendingChange {
  id: string;
  toolCallId: string;
  title: string;
  details: string[];
}

interface TurnResult {
  messages: ChatMessage[];
  reply: string | null;
  pending: PendingChange | null;
  activity: string[];
  used: number;
  limit: number;
}

/** What the panel shows, in order (history itself stays in OpenAI format). */
export type Bubble =
  | { kind: 'user'; text: string }
  | { kind: 'assistant'; text: string; activity: string[] }
  | {
      kind: 'change';
      change: PendingChange;
      state: 'waiting' | 'done' | 'failed' | 'declined';
      note?: string;
    }
  | { kind: 'error'; text: string };

interface AssistantState {
  open: boolean;
  /** Branch the conversation belongs to; switching branch starts over. */
  branchId: string | null;
  history: ChatMessage[];
  bubbles: Bubble[];
  setOpen: (open: boolean) => void;
  reset: (branchId: string | null) => void;
  append: (msgs: ChatMessage[], bubbles: Bubble[]) => void;
  updateChange: (id: string, patch: Partial<Extract<Bubble, { kind: 'change' }>>) => void;
}

/** In-memory only: a conversation is gone on reload, never stored in the browser. */
export const useAssistantStore = create<AssistantState>((set) => ({
  open: false,
  branchId: null,
  history: [],
  bubbles: [],
  setOpen: (open) => set({ open }),
  reset: (branchId) => set({ branchId, history: [], bubbles: [] }),
  append: (msgs, bubbles) =>
    set((s) => ({ history: [...s.history, ...msgs], bubbles: [...s.bubbles, ...bubbles] })),
  updateChange: (id, patch) =>
    set((s) => ({
      bubbles: s.bubbles.map((b) =>
        b.kind === 'change' && b.change.id === id ? { ...b, ...patch } : b,
      ),
    })),
}));

const STATUS_KEY = ['assistant', 'status'];

/** Whether the assistant can be offered here (cloud only, account switched on, platform set up). */
export function useAssistantStatus() {
  const signedIn = useAuthStore((s) => !!s.accessToken);
  const branchId = useActiveBranchStore((s) => s.activeBranchId);
  const { isEdge, loaded } = useEdgeMode();
  return useQuery({
    queryKey: [...STATUS_KEY, branchId],
    enabled: signedIn && !!branchId && loaded && !isEdge,
    staleTime: 60_000,
    retry: false,
    meta: { suppressErrorToast: true },
    queryFn: () => customInstance<AssistantStatus>({ url: '/assistant/status', method: 'GET' }),
  });
}

export function useAssistantChat() {
  const qc = useQueryClient();
  return useMutation({
    meta: { suppressErrorToast: true },
    mutationFn: (data: { messages: ChatMessage[]; locale: string }) =>
      customInstance<TurnResult>({ url: '/assistant/chat', method: 'POST', data }),
    onSettled: () => qc.invalidateQueries({ queryKey: STATUS_KEY }),
  });
}

export function useConfirmChange() {
  return useMutation({
    meta: { suppressErrorToast: true },
    mutationFn: (id: string) =>
      customInstance<{ toolCallId: string; ok: boolean; result: string; title: string }>({
        url: `/assistant/actions/${encodeURIComponent(id)}/confirm`,
        method: 'POST',
      }),
  });
}

export function useDeclineChange() {
  return useMutation({
    meta: { suppressErrorToast: true },
    mutationFn: (id: string) =>
      customInstance<{ toolCallId: string }>({
        url: `/assistant/actions/${encodeURIComponent(id)}/decline`,
        method: 'POST',
      }),
  });
}
