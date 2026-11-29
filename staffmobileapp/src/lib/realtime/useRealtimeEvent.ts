import { useEffect, useRef } from 'react';
import { useRealtime } from './RealtimeProvider';
import type { RealtimeEventMap, RealtimeEventName } from './events';

/** Subscribe to a typed realtime event for the lifetime of the component. */
export function useRealtimeEvent<E extends RealtimeEventName>(
  event: E,
  handler: (payload: RealtimeEventMap[E]) => void,
): void {
  const { socket } = useRealtime();
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => {
    if (!socket) return;
    const listener = (payload: RealtimeEventMap[E]) => ref.current(payload);
    socket.on(event, listener as never);
    return () => {
      socket.off(event, listener as never);
    };
  }, [socket, event]);
}

/** Subscribe to every event whose name matches `match` (e.g. order.* / kds:ticket.*). */
export function useRealtimeMatch(
  match: (event: string) => boolean,
  handler: (event: string, payload: unknown) => void,
): void {
  const { socket } = useRealtime();
  const ref = useRef({ match, handler });
  ref.current = { match, handler };
  useEffect(() => {
    if (!socket) return;
    const listener = (event: string, payload: unknown) => {
      if (ref.current.match(event)) ref.current.handler(event, payload);
    };
    socket.onAny(listener);
    return () => {
      socket.offAny(listener);
    };
  }, [socket]);
}
