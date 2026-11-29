import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { asyncJSONStorage } from './storage';

/** Per-device branch selection; drives the X-Branch-Id header + realtime room. */
interface BranchState {
  activeBranchId: string | null;
  hydrated: boolean;
  setActiveBranch: (branchId: string) => void;
  clearBranch: () => void;
}

export const useBranchStore = create<BranchState>()(
  persist(
    (set) => ({
      activeBranchId: null,
      hydrated: false,
      setActiveBranch: (branchId) => set({ activeBranchId: branchId }),
      clearBranch: () => set({ activeBranchId: null }),
    }),
    {
      name: 'staff-branch',
      storage: asyncJSONStorage,
      partialize: (s) => ({ activeBranchId: s.activeBranchId }),
      onRehydrateStorage: () => () => {
        useBranchStore.setState({ hydrated: true });
      },
    },
  ),
);
