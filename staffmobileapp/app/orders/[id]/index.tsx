import { useMemo, useState } from 'react';
import { Pressable, Text, View, useWindowDimensions } from 'react-native';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useTranslations } from '@/i18n';
import { useOrdersControllerGet } from '@/api/generated/orders/orders';
import type { MenuItemDetailResponse, OrderItemResponse } from '@/api/generated/model';
import { useOrderBuilder } from '@/lib/useOrderBuilder';
import { useOrderActions } from '@/lib/useOrderActions';
import { useFloorPlan } from '@/lib/useFloorPlan';
import { canTransact } from '@/lib/payments';
import { PERMISSIONS, useEffectivePermissions } from '@/lib/permissions';
import { useRealtimeEvent } from '@/lib/realtime/useRealtimeEvent';
import { useManagerApproval, useDiscountStepUp } from '@/components/approval';
import { Badge, Chip, ErrorState, Loading, Row, Screen } from '@/components/ui';
import { MenuPane } from '@/components/order/MenuPane';
import { OrderPane } from '@/components/order/OrderPane';
import { ModifierSheet } from '@/components/order/ModifierSheet';
import { ActionsSheet, DiscountSheet, MoveTableSheet, ReasonSheet, type ActionKey } from '@/components/order/Sheets';
import { colors, space } from '@/theme';
import { RoomTimerForTable } from '@/components/rooms/RoomTimerBar';

/** Order builder: menu + current order (side-by-side on tablets, tabs on phones). */
export default function OrderScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const t = useTranslations('builder');
  const ta = useTranslations('actions');
  const ts = useTranslations('staff.order');
  const to = useTranslations('orderStatus');
  const tc = useTranslations('common');
  const { width } = useWindowDimensions();
  const wide = width >= 820;

  const orderQ = useOrdersControllerGet(id, { query: { enabled: Boolean(id), staleTime: 5_000 } });
  const order = orderQ.data;
  const builder = useOrderBuilder(id);
  const { requestApproval, ApprovalModal } = useManagerApproval();
  const { requestStepUp, StepUpModal } = useDiscountStepUp();
  const actions = useOrderActions(id, requestApproval, requestStepUp);
  const permissions = useEffectivePermissions();
  const { data: floors } = useFloorPlan();

  const [tab, setTab] = useState<'menu' | 'order'>('menu');
  const [picked, setPicked] = useState<MenuItemDetailResponse | null>(null);
  const [sheet, setSheet] = useState<null | 'actions' | 'discount' | 'move' | 'cancelOrder'>(null);
  const [cancelItem, setCancelItem] = useState<OrderItemResponse | null>(null);

  useRealtimeEvent('order.updated', (e) => {
    if (e.orderId === id) void orderQ.refetch();
  });
  useRealtimeEvent('order.ready', (e) => {
    if (e.orderId === id) void orderQ.refetch();
  });

  const tableName = useMemo(() => {
    if (!order?.tableId) return null;
    for (const f of floors ?? []) {
      const tb = f.tables.find((x) => x.id === order.tableId);
      if (tb) return tb.name;
    }
    return null;
  }, [floors, order?.tableId]);

  if (orderQ.isLoading) return <Screen><Loading /></Screen>;
  if (orderQ.isError || !order) {
    return (
      <Screen>
        <Stack.Screen options={{ title: '' }} />
        <ErrorState message={t('orderLoadError')} onRetry={() => orderQ.refetch()} retryLabel={tc('retry')} />
      </Screen>
    );
  }

  const open = canTransact(order);
  const itemCount = order.items?.filter((i) => i.status !== 'CANCELLED').length ?? 0;
  const title = order.type === 'TAKEAWAY' ? t('takeaway') : `${t('tableFallback')} ${tableName ?? ''}`.trim();

  async function addItem(item: MenuItemDetailResponse, extra?: { quantity: number; selectedOptionIds: string[]; note?: string }) {
    const ok = await builder.add({
      menuItemId: item.id,
      quantity: extra?.quantity ?? 1,
      selectedOptionIds: extra?.selectedOptionIds ?? [],
      ...(extra?.note ? { note: extra.note } : {}),
    });
    if (ok) setPicked(null);
  }

  function onPick(item: MenuItemDetailResponse) {
    if ((item.modifierGroups?.length ?? 0) > 0) setPicked(item);
    else void addItem(item);
  }

  function onAction(a: ActionKey) {
    setSheet(null);
    if (a === 'discount') setTimeout(() => setSheet('discount'), 250);
    else if (a === 'move') setTimeout(() => setSheet('move'), 250);
    else if (a === 'served') void actions.markServed();
    else if (a === 'cancel') setTimeout(() => setSheet('cancelOrder'), 250);
  }

  const canAction = {
    discount: actions.canRequestDiscount,
    move: order.type === 'DINE_IN' && permissions.includes(PERMISSIONS.ORDER_MOVE_TABLE),
    served: actions.canEdit,
    cancel: actions.canCancel,
  };

  const pane = (
    <OrderPane
      order={order}
      builder={builder}
      canCancel={actions.canCancel}
      readOnly={!open}
      onCancelItem={(item) => setCancelItem(item)}
      onCheckout={() => router.push(`/orders/${order.id}/checkout`)}
    />
  );

  return (
    <Screen padded={false} edges={['bottom']}>
      <Stack.Screen
        options={{
          title: `${title} · #${order.orderNumber}`,
          headerRight: () =>
            open && Object.values(canAction).some(Boolean) ? (
              <Pressable onPress={() => setSheet('actions')} hitSlop={10}>
                <Ionicons name="ellipsis-horizontal-circle" size={28} color={colors.text} />
              </Pressable>
            ) : null,
        }}
      />
      <View style={{ paddingHorizontal: space.lg, paddingTop: space.sm }}>
        <Row style={{ justifyContent: 'space-between' }}>
          <Badge label={to(order.status)} color={open ? colors.info : colors.textMuted} />
          {order.fiscalStatus === 'FAILED' ? <Badge label={t('fiscalError')} color={colors.danger} /> : null}
          {!wide ? (
            <Row>
              <Chip label={ts('menu')} active={tab === 'menu'} onPress={() => setTab('menu')} />
              <Chip label={`${ts('items')} (${itemCount})`} active={tab === 'order'} onPress={() => setTab('order')} />
            </Row>
          ) : null}
        </Row>
      </View>
      {/* ROOMS-1: hourly room clock (rooms only). */}
      {open ? <RoomTimerForTable tableId={order.tableId} /> : null}
      <View style={{ flex: 1, flexDirection: wide ? 'row' : 'column', padding: space.lg, paddingTop: space.sm, gap: space.lg }}>
        {open && (wide || tab === 'menu') ? (
          <View style={{ flex: wide ? 3 : 1 }}>
            <MenuPane onPick={onPick} disabled={!builder.canCreate || builder.adding} columns={wide ? 3 : 2} />
          </View>
        ) : null}
        {!open || wide || tab === 'order' ? <View style={{ flex: wide ? 2 : 1 }}>{pane}</View> : null}
      </View>
      {!wide && tab === 'menu' && open && itemCount > 0 ? (
        <Pressable
          onPress={() => setTab('order')}
          style={{
            margin: space.lg,
            marginTop: 0,
            backgroundColor: colors.accent,
            borderRadius: 14,
            padding: space.md,
            flexDirection: 'row',
            justifyContent: 'space-between',
          }}
        >
          <Text style={{ color: colors.accentText, fontWeight: '800', fontSize: 16 }}>
            {ts('items')} · {itemCount}
          </Text>
          <Text style={{ color: colors.accentText, fontWeight: '800', fontSize: 16 }}>→</Text>
        </Pressable>
      ) : null}

      <ModifierSheet
        item={picked}
        adding={builder.adding}
        onClose={() => setPicked(null)}
        onAdd={(extra) => picked && void addItem(picked, extra)}
      />
      <ActionsSheet visible={sheet === 'actions'} onClose={() => setSheet(null)} onAction={onAction} can={canAction} />
      <DiscountSheet
        order={order}
        visible={sheet === 'discount'}
        busy={actions.discounting}
        onClose={() => setSheet(null)}
        onApply={async (args) => {
          setSheet(null);
          await actions.applyDiscount(args);
        }}
        onRemove={async () => {
          setSheet(null);
          await actions.removeDiscount();
        }}
      />
      <MoveTableSheet
        visible={sheet === 'move'}
        currentTableId={order.tableId ?? null}
        busy={actions.moving}
        onClose={() => setSheet(null)}
        onPick={async (tableId) => {
          setSheet(null);
          await actions.moveTable(tableId);
        }}
      />
      <ReasonSheet
        visible={sheet === 'cancelOrder'}
        title={ta('cancelOrderTitle')}
        body={ta('cancelOrderBody')}
        confirmLabel={ta('cancelOrder')}
        busy={actions.cancelling}
        onClose={() => setSheet(null)}
        onSubmit={async (reason) => {
          setSheet(null);
          await actions.cancelOrder(reason);
        }}
      />
      <ReasonSheet
        visible={cancelItem !== null}
        title={ta('cancelItemTitle')}
        body={cancelItem ? `${cancelItem.quantity} × ${cancelItem.nameSnapshot}` : undefined}
        confirmLabel={ta('cancelItem')}
        busy={actions.cancelling}
        onClose={() => setCancelItem(null)}
        onSubmit={async (reason) => {
          const item = cancelItem;
          setCancelItem(null);
          if (item) await actions.cancelItem(item.id, reason);
        }}
      />
      {ApprovalModal}
      {StepUpModal}
    </Screen>
  );
}

