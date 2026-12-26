import { useEffect, type ReactNode } from 'react';
import { useAuthStore } from '@/stores/auth';
import { useBranchStore } from '@/stores/branch';
import { useEndpointStore } from '@/stores/endpoint';
import { useDeviceStore } from '@/stores/device';
import { useStationStore } from '@/stores/station';
import { Loading, Screen } from '@/components/ui';
import { RealtimeProvider } from '@/lib/realtime/RealtimeProvider';
import { EnrollScreen } from './EnrollScreen';
import { StaffLoginScreen } from './StaffLoginScreen';
import { BranchGate } from './BranchGate';

/**
 * Outer gates (same order as the POS/KDS web apps):
 *   1. stores hydrated  2. device enrolled  3. staff signed in (PIN)
 *   4. branch resolved  → realtime + app navigator
 */
export function AppGate({ children }: { children: ReactNode }) {
  const authHydrated = useAuthStore((s) => s.hydrated);
  const accessToken = useAuthStore((s) => s.accessToken);
  const branchHydrated = useBranchStore((s) => s.hydrated);
  const endpointHydrated = useEndpointStore((s) => s.hydrated);
  const stationHydrated = useStationStore((s) => s.hydrated);
  const deviceHydrated = useDeviceStore((s) => s.hydrated);
  const secret = useDeviceStore((s) => s.secret);
  const loadDevice = useDeviceStore((s) => s.load);

  useEffect(() => {
    void loadDevice();
  }, [loadDevice]);

  if (!authHydrated || !branchHydrated || !endpointHydrated || !deviceHydrated || !stationHydrated) {
    return (
      <Screen>
        <Loading />
      </Screen>
    );
  }
  if (!secret) return <EnrollScreen />;
  if (!accessToken) return <StaffLoginScreen />;
  return (
    <BranchGate>
      <RealtimeProvider>{children}</RealtimeProvider>
    </BranchGate>
  );
}
