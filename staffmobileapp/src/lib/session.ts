import { axiosInstance } from '@/api/mutator';
import { useAuthStore } from '@/stores/auth';
import { useDeviceStore } from '@/stores/device';
import { useBranchStore } from '@/stores/branch';
import { queryClient } from './queryClient';

/** End the staff session (best-effort server logout) and drop cached data. */
export async function signOut(): Promise<void> {
  const refreshToken = useAuthStore.getState().refreshToken;
  try {
    if (refreshToken) await axiosInstance.post('/auth/logout', { refreshToken }, { timeout: 5000 });
  } catch {
    /* offline / already expired — fine */
  }
  useAuthStore.getState().clear();
  queryClient.clear();
}

/** Forget the device enrollment entirely (manager must set it up again). */
export async function resetDevice(): Promise<void> {
  await signOut();
  useBranchStore.getState().clearBranch();
  await useDeviceStore.getState().reset();
}
