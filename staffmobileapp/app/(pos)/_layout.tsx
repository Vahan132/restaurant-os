import { Redirect, Tabs } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useTranslations } from '@/i18n';
import { useDeviceStore } from '@/stores/device';
import { useAuthStore } from '@/stores/auth';
import { colors } from '@/theme';
import { toast } from '@/lib/toast';
import { useHasPermission, STAFF_PERMISSIONS } from '@/lib/permissions';
import { usePendingOrderRequests, useOrderRequestsInvalidator } from '@/lib/useOrderRequests';
import { useFloorRealtimeSync, usePermissionsRealtimeSync } from '@/lib/realtime/useFloorRealtimeSync';
import { useRealtimeEvent } from '@/lib/realtime/useRealtimeEvent';
import { useFeatures } from '@/lib/useFeatures';

/** Bottom tabs for the POS / waiter / host device. */
export default function PosLayout() {
  const ts = useTranslations('staff.tabs');
  const tn = useTranslations('notifications');
  const tr = useTranslations('requests');
  const surface = useDeviceStore((s) => s.surface);
  const me = useAuthStore((s) => s.user);
  // FEATURES-1: switched-off features lose their tab.
  const features = useFeatures();
  const canReservations =
    useHasPermission(STAFF_PERMISSIONS.RESERVATION_MANAGE) && features.has('RESERVATIONS');
  const { count, canList } = usePendingOrderRequests();
  const invalidateRequests = useOrderRequestsInvalidator();

  useFloorRealtimeSync();
  usePermissionsRealtimeSync();

  // Kitchen says an order is ready → nudge its waiter.
  useRealtimeEvent('order.ready', (e) => {
    if (e.waiterId && me?.id && e.waiterId !== me.id) return;
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
    toast.success(
      tn('orderReady'),
      e.tableName ? tn('orderReadyForTable', { table: e.tableName }) : e.orderNumber ? `#${e.orderNumber}` : undefined,
    );
  });
  useRealtimeEvent('order_request.new', () => {
    invalidateRequests();
    if (canList) toast.info(tr('newTitle'), tr('newBody'));
  });
  useRealtimeEvent('order_request.updated', () => invalidateRequests());

  if (surface === 'KDS') return <Redirect href="/kitchen" />;

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.border },
        tabBarActiveTintColor: colors.accent,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarLabelStyle: { fontSize: 12, fontWeight: '600' },
      }}
    >
      <Tabs.Screen
        name="tables"
        options={{
          // BIZTYPE-1: "Rooms" for entertainment venues, "Tables & rooms" for mixed.
          title: ts(
            features.businessType === 'ENTERTAINMENT'
              ? 'tablesEntertainment'
              : features.businessType === 'MIXED'
                ? 'tablesMixed'
                : 'tables',
          ),
          tabBarIcon: ({ color, size }) => <Ionicons name="grid-outline" color={color} size={size} />,
        }}
      />
      <Tabs.Screen
        name="orders"
        options={{ title: ts('orders'), tabBarIcon: ({ color, size }) => <Ionicons name="receipt-outline" color={color} size={size} /> }}
      />
      <Tabs.Screen
        name="reservations"
        options={{
          title: ts('reservations'),
          href: canReservations ? undefined : null,
          tabBarIcon: ({ color, size }) => <Ionicons name="calendar-outline" color={color} size={size} />,
        }}
      />
      <Tabs.Screen
        name="requests"
        options={{
          title: ts('requests'),
          href: canList ? undefined : null,
          tabBarBadge: count > 0 ? count : undefined,
          tabBarIcon: ({ color, size }) => <Ionicons name="notifications-outline" color={color} size={size} />,
        }}
      />
      <Tabs.Screen
        name="more"
        options={{ title: ts('more'), tabBarIcon: ({ color, size }) => <Ionicons name="ellipsis-horizontal" color={color} size={size} /> }}
      />
    </Tabs>
  );
}
