import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { asyncJSONStorage } from './storage';

export type Station = 'KITCHEN' | 'BAR' | 'DESSERT' | 'OTHER';
export const ALL_STATIONS: Station[] = ['KITCHEN', 'BAR', 'DESSERT', 'OTHER'];

/** KDS: the station this kitchen screen is pinned to + sound preference. */
interface StationState {
  station: Station | null;
  muted: boolean;
  hydrated: boolean;
  setStation: (s: Station | null) => void;
  setMuted: (m: boolean) => void;
}

export const useStationStore = create<StationState>()(
  persist(
    (set) => ({
      station: null,
      muted: false,
      hydrated: false,
      setStation: (station) => set({ station }),
      setMuted: (muted) => set({ muted }),
    }),
    {
      name: 'staff-kds-station',
      storage: asyncJSONStorage,
      partialize: (s) => ({ station: s.station, muted: s.muted }),
      onRehydrateStorage: () => () => {
        useStationStore.setState({ hydrated: true });
      },
    },
  ),
);
