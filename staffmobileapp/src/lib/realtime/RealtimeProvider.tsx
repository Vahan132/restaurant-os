import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { AppState } from 'react-native';
import { io, type Socket } from 'socket.io-client';
import { useAuthStore } from '@/stores/auth';
import { useBranchStore } from '@/stores/branch';
import { resolveSocket, useEndpointStore } from '@/stores/endpoint';
import { useStationStore } from '@/stores/station';
import { useDeviceStore } from '@/stores/device';

/**
 * One socket.io connection to the `/realtime` namespace for the whole app.
 * Handshake carries { token, branchId } (+ station on a kitchen device, which
 * also emits `kds:subscribe` so the station room's kds:ticket.* events arrive).
 * Reconnects when token / branch / station / endpoint change and when the app
 * returns to the foreground. `reconnectCount` lets screens refetch after drops.
 */
interface RealtimeContextValue {
  socket: Socket | null;
  connected: boolean;
  reconnectCount: number;
}

const RealtimeContext = createContext<RealtimeContextValue>({
  socket: null,
  connected: false,
  reconnectCount: 0,
});

export function RealtimeProvider({ children }: { children: ReactNode }) {
  const accessToken = useAuthStore((s) => s.accessToken);
  const branchId = useBranchStore((s) => s.activeBranchId);
  const surface = useDeviceStore((s) => s.surface);
  const station = useStationStore((s) => s.station);
  const target = useEndpointStore((s) => s.target);
  const hubBaseUrl = useEndpointStore((s) => s.hubBaseUrl);
  const cloudBaseUrl = useEndpointStore((s) => s.cloudBaseUrl);

  const [socket, setSocket] = useState<Socket | null>(null);
  const [connected, setConnected] = useState(false);
  const [reconnectCount, setReconnectCount] = useState(0);
  const hadConnected = useRef(false);

  const kdsStation = surface === 'KDS' ? station : null;

  useEffect(() => {
    if (!accessToken || !branchId) {
      setSocket(null);
      setConnected(false);
      return;
    }
    const { url, path } = resolveSocket();
    hadConnected.current = false;
    const s = io(`${url}/realtime`, {
      transports: ['websocket'],
      auth: { token: accessToken, branchId, ...(kdsStation ? { station: kdsStation } : {}) },
      path,
      reconnection: true,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 5000,
    });
    s.on('connect', () => {
      setConnected(true);
      if (kdsStation) {
        s.emit('kds:subscribe', { branchId, stations: [kdsStation], station: kdsStation });
      }
      if (hadConnected.current) setReconnectCount((n) => n + 1);
      hadConnected.current = true;
    });
    s.on('disconnect', () => setConnected(false));
    s.on('connect_error', () => setConnected(false));
    setSocket(s);

    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active' && !s.connected) s.connect();
    });

    return () => {
      sub.remove();
      s.removeAllListeners();
      s.disconnect();
      setSocket(null);
      setConnected(false);
    };
  }, [accessToken, branchId, kdsStation, target, hubBaseUrl, cloudBaseUrl]);

  const value = useMemo(
    () => ({ socket, connected, reconnectCount }),
    [socket, connected, reconnectCount],
  );
  return <RealtimeContext.Provider value={value}>{children}</RealtimeContext.Provider>;
}

export function useRealtime(): RealtimeContextValue {
  return useContext(RealtimeContext);
}
