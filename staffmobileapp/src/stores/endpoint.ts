import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { DEFAULT_API_BASE_URL } from '@/config';
import { asyncJSONStorage } from './storage';
import { socketFromApiBase } from '@/lib/socketUrl';

/**
 * Which backend this device talks to:
 *  - cloud: the API base URL (e.g. https://host/res/api). Editable on the device.
 *  - hub:   a Local hub on the restaurant LAN (e.g. http://192.168.1.20:3001).
 * Persisted per device; survives sign-out.
 */
export type ApiTarget = 'cloud' | 'hub';

interface EndpointState {
  target: ApiTarget;
  cloudBaseUrl: string;
  hubBaseUrl: string | null;
  hydrated: boolean;
  setCloud: (cloudBaseUrl?: string) => void;
  setHub: (hubBaseUrl: string) => void;
}

export function normalizeBaseUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let v = raw.trim().replace(/\/+$/, '');
  if (!v) return null;
  if (!/^https?:\/\//i.test(v)) v = `https://${v}`;
  return v;
}

export const useEndpointStore = create<EndpointState>()(
  persist(
    (set, get) => ({
      target: 'cloud',
      cloudBaseUrl: DEFAULT_API_BASE_URL,
      hubBaseUrl: null,
      hydrated: false,
      setCloud: (cloudBaseUrl) =>
        set({
          target: 'cloud',
          cloudBaseUrl: normalizeBaseUrl(cloudBaseUrl) ?? get().cloudBaseUrl,
        }),
      setHub: (hubBaseUrl) => {
        const url = normalizeBaseUrl(hubBaseUrl);
        if (!url) return;
        set({ target: 'hub', hubBaseUrl: url });
      },
    }),
    {
      name: 'staff-endpoint',
      storage: asyncJSONStorage,
      partialize: (s) => ({ target: s.target, cloudBaseUrl: s.cloudBaseUrl, hubBaseUrl: s.hubBaseUrl }),
      onRehydrateStorage: () => () => {
        useEndpointStore.setState({ hydrated: true });
      },
    },
  ),
);

/** REST base URL right now. */
export function resolveApiBaseUrl(): string {
  const { target, hubBaseUrl, cloudBaseUrl } = useEndpointStore.getState();
  if (target === 'hub' && hubBaseUrl) return hubBaseUrl;
  return cloudBaseUrl || DEFAULT_API_BASE_URL;
}

/**
 * Socket.IO origin + path. Cloud sits behind nginx: an API at
 * https://host/res/api has its socket at https://host with path /res/socket.io.
 * A hub (no proxy) serves socket.io on its own origin with the default path.
 */
export function resolveSocket(): { url: string; path?: string } {
  const { target, hubBaseUrl } = useEndpointStore.getState();
  if (target === 'hub' && hubBaseUrl) return { url: hubBaseUrl };
  return socketFromApiBase(resolveApiBaseUrl());
}

export { socketFromApiBase } from '@/lib/socketUrl';
