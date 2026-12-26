import { Redirect } from 'expo-router';
import { useDeviceStore } from '@/stores/device';

/** Land on the surface this device was enrolled for. */
export default function Index() {
  const surface = useDeviceStore((s) => s.surface);
  return <Redirect href={surface === 'KDS' ? '/kitchen' : '/tables'} />;
}
