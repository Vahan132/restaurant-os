import { create } from 'zustand';
import { secure } from './storage';

/**
 * Device enrollment. A device is enrolled ONCE by a manager for a surface:
 *  - POS: waiter / cashier / host phone or tablet
 *  - KDS: kitchen display tablet
 * The backend returns the secret once; it lives in the keychain. A synchronous
 * in-memory mirror lets the axios interceptor read it without awaiting.
 */
export type DeviceSurface = 'POS' | 'KDS';

const SECRET_KEY = 'staff-device-secret';
const SURFACE_KEY = 'staff-device-surface';
const LABEL_KEY = 'staff-device-label';

interface DeviceState {
  secret: string | null;
  surface: DeviceSurface | null;
  label: string | null;
  hydrated: boolean;
  load: () => Promise<void>;
  enroll: (secret: string, surface: DeviceSurface, label: string) => Promise<void>;
  reset: () => Promise<void>;
}

export const useDeviceStore = create<DeviceState>((set, get) => ({
  secret: null,
  surface: null,
  label: null,
  hydrated: false,
  load: async () => {
    if (get().hydrated) return;
    try {
      const [secret, surface, label] = await Promise.all([
        secure.getItem(SECRET_KEY) as Promise<string | null>,
        secure.getItem(SURFACE_KEY) as Promise<string | null>,
        secure.getItem(LABEL_KEY) as Promise<string | null>,
      ]);
      set({
        secret: secret || null,
        surface: surface === 'KDS' ? 'KDS' : surface === 'POS' ? 'POS' : null,
        label: label || null,
        hydrated: true,
      });
    } catch {
      set({ hydrated: true });
    }
  },
  enroll: async (secret, surface, label) => {
    set({ secret, surface, label, hydrated: true });
    await Promise.all([
      secure.setItem(SECRET_KEY, secret),
      secure.setItem(SURFACE_KEY, surface),
      secure.setItem(LABEL_KEY, label),
    ]);
  },
  reset: async () => {
    set({ secret: null, surface: null, label: null });
    await Promise.all([
      secure.removeItem(SECRET_KEY),
      secure.removeItem(SURFACE_KEY),
      secure.removeItem(LABEL_KEY),
    ]);
  },
}));

export function getDeviceSecret(): string | null {
  return useDeviceStore.getState().secret;
}
