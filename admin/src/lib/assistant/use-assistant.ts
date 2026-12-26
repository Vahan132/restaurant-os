'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { create } from 'zustand';

import { customInstance } from '@/api/mutator';
import { useEdgeMode } from '@/lib/edge/use-edge-mode';
import { useActiveBranchStore } from '@/stores/active-branch';
import { useAuthStore } from '@/stores/auth';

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
  /** AI-4: touches passwords, PINs, keys, billing, payments, HDM… */
  sensitive?: boolean;
}

/** What the panel shows, in order. Built and saved by the server (AI-4). */
export type Bubble =
  | { kind: 'user'; text: string }
  | { kind: 'assistant'; text: string; activity: string[] }
  | {
      kind: 'change';
      change: PendingChange;
      state: 'waiting' | 'done' | 'failed' | 'declined' | 'expired';
      note?: string;
    }
  | { kind: 'error'; text: string };

/** AI-4: one saved chat. */
export interface ConversationView {
  id: string;
  title: string;
  bubbles: Bubble[];
  waiting: boolean;
  used: number;
  limit: number;
}

export interface ConversationSummary {
  id: string;
  title: string;
  updatedAt: string;
}

export interface AssistantSettings {
  sensitiveActions: boolean;
  changedAt: string | null;
  changedBy: string | null;
}

export type PanelView = 'chat' | 'history' | 'settings';

interface AssistantState {
  open: boolean;
  view: PanelView;
  /** Branch the open chat belongs to; switching branch closes it. */
  branchId: string | null;
  /** The open saved chat (null = a new one on the next message). */
  conversation: ConversationView | null;
  /** The message being sent, shown until the server answers. */
  sending: string | null;
  /** A failure that is not part of the saved chat. */
  error: string | null;
  setOpen: (open: boolean) => void;
  setView: (view: PanelView) => void;
  reset: (branchId: string | null) => void;
  show: (conversation: ConversationView | null) => void;
  setSending: (text: string | null) => void;
  setError: (error: string | null) => void;
}

/** Only the open chat lives here; the chats themselves are saved on the server. */
export const useAssistantStore = create<AssistantState>((set) => ({
  open: false,
  view: 'chat',
  branchId: null,
  conversation: null,
  sending: null,
  error: null,
  setOpen: (open) => set({ open }),
  setView: (view) => set({ view }),
  reset: (branchId) =>
    set({ branchId, conversation: null, sending: null, error: null, view: 'chat' }),
  show: (conversation) => set({ conversation, sending: null, error: null, view: 'chat' }),
  setSending: (sending) => set({ sending, error: null }),
  setError: (error) => set({ error, sending: null }),
}));

const STATUS_KEY = ['assistant', 'status'];
const LIST_KEY = ['assistant', 'conversations'];
const SETTINGS_KEY = ['assistant', 'settings'];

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

/** AI-4: my saved chats in the active branch. */
export function useConversations(enabled: boolean) {
  const branchId = useActiveBranchStore((s) => s.activeBranchId);
  return useQuery({
    queryKey: [...LIST_KEY, branchId],
    enabled: enabled && !!branchId,
    meta: { suppressErrorToast: true },
    // The API wraps lists as { data, pagination }, which the mutator turns into
    // { items, pagination }; accept a bare array too.
    queryFn: async () => {
      const body = await customInstance<
        ConversationSummary[] | { items?: ConversationSummary[] }
      >({ url: '/assistant/conversations', method: 'GET' });
      return Array.isArray(body) ? body : Array.isArray(body?.items) ? body.items : [];
    },
  });
}

export function useOpenConversation() {
  return useMutation({
    meta: { suppressErrorToast: true },
    mutationFn: (id: string) =>
      customInstance<ConversationView>({
        url: `/assistant/conversations/${encodeURIComponent(id)}`,
        method: 'GET',
      }),
  });
}

export function useDeleteConversation() {
  const qc = useQueryClient();
  return useMutation({
    meta: { suppressErrorToast: true },
    mutationFn: (id: string) =>
      customInstance<{ deleted: boolean }>({
        url: `/assistant/conversations/${encodeURIComponent(id)}`,
        method: 'DELETE',
      }),
    onSettled: () => qc.invalidateQueries({ queryKey: LIST_KEY }),
  });
}

function useAfterTurn() {
  const qc = useQueryClient();
  return () => {
    void qc.invalidateQueries({ queryKey: STATUS_KEY });
    void qc.invalidateQueries({ queryKey: LIST_KEY });
  };
}

export function useAssistantChat() {
  const after = useAfterTurn();
  return useMutation({
    meta: { suppressErrorToast: true },
    mutationFn: (data: { conversationId?: string; message: string; locale: string }) =>
      customInstance<ConversationView>({ url: '/assistant/chat', method: 'POST', data }),
    onSettled: after,
  });
}

export function useConfirmChange() {
  const after = useAfterTurn();
  return useMutation({
    meta: { suppressErrorToast: true },
    mutationFn: ({ id, locale }: { id: string; locale: string }) =>
      customInstance<ConversationView>({
        url: `/assistant/actions/${encodeURIComponent(id)}/confirm`,
        method: 'POST',
        data: { locale },
      }),
    onSettled: after,
  });
}

export function useDeclineChange() {
  return useMutation({
    meta: { suppressErrorToast: true },
    mutationFn: (id: string) =>
      customInstance<ConversationView>({
        url: `/assistant/actions/${encodeURIComponent(id)}/decline`,
        method: 'POST',
      }),
  });
}

/** AI-4: the account's sensitive-actions switch. */
export function useAssistantSettings(enabled: boolean) {
  return useQuery({
    queryKey: SETTINGS_KEY,
    enabled,
    meta: { suppressErrorToast: true },
    queryFn: () =>
      customInstance<AssistantSettings>({ url: '/assistant/settings', method: 'GET' }),
  });
}

export function useSaveAssistantSettings() {
  const qc = useQueryClient();
  return useMutation({
    meta: { suppressErrorToast: true },
    mutationFn: (data: { sensitiveActions: boolean; acknowledge?: boolean }) =>
      customInstance<AssistantSettings>({ url: '/assistant/settings', method: 'PUT', data }),
    onSuccess: (data) => qc.setQueryData(SETTINGS_KEY, data),
  });
}
