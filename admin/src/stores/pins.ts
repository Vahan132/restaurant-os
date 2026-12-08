import { create } from 'zustand';
import { persist } from 'zustand/middleware';

const MAX_PINS = 8;

/** NAV-2 — pages pinned to Home, per browser. Ids are PageDef ids. */
interface PinsState {
  pins: string[];
  toggle: (id: string) => void;
}

export const usePinsStore = create<PinsState>()(
  persist(
    (set) => ({
      pins: ['orders', 'tables', 'menuItems', 'invStock', 'reports'],
      toggle: (id) =>
        set((s) => ({
          pins: s.pins.includes(id)
            ? s.pins.filter((x) => x !== id)
            : [...s.pins, id].slice(-MAX_PINS),
        })),
    }),
    { name: 'restaurant-os-pins' },
  ),
);
