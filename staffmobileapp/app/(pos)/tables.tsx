import { useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, RefreshControl, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslations } from '@/i18n';
import type { OrderResponse, TableResponse } from '@/api/generated/model';
import { useFloorPlan } from '@/lib/useFloorPlan';
import { useActiveOrders } from '@/lib/useActiveOrders';
import { useOrderFlow } from '@/lib/useOrderFlow';
import { useMoney } from '@/lib/useMoney';
import { toast } from '@/lib/toast';
import { useActiveBranch } from '@/lib/useBranches';
import { Button, Chip, ErrorState, H1, Loading, P, Row, Screen } from '@/components/ui';
import { ConnectionDot } from '@/components/ConnectionDot';
import { colors, radii, space, tableStatusColor } from '@/theme';

/** Table select home (mobile port of TableSelectHome). */
export default function TablesScreen() {
  const t = useTranslations('home');
  const tc = useTranslations('confirm');
  const tt = useTranslations('table');
  const tCommon = useTranslations('common');
  const branch = useActiveBranch();
  const [mine, setMine] = useState(false);
  const [floorId, setFloorId] = useState<string>('all');
  const { data: floors, isLoading, isError, refetch, isRefetching } = useFloorPlan();
  const orders = useActiveOrders({ mine });
  const flow = useOrderFlow();
  const { width } = useWindowDimensions();
  const columns = width >= 1000 ? 6 : width >= 700 ? 4 : 3;
  const tileWidth = (width - space.lg * 2 - space.sm * (columns - 1)) / columns;

  const allFloors = useMemo(() => floors ?? [], [floors]);
  const visible = floorId === 'all' ? allFloors : allFloors.filter((f) => f.id === floorId);

  function onSelect(table: TableResponse) {
    switch (table.status) {
      case 'AVAILABLE':
        void flow.openDineIn(table.id);
        break;
      case 'OCCUPIED':
        void flow.resume(table.id, orders.ordersByTableId.get(table.id));
        break;
      case 'RESERVED':
        Alert.alert(tc('reservedTitle'), tc('reservedBody', { table: table.name }), [
          { text: tCommon('cancel'), style: 'cancel' },
          { text: tc('reservedConfirm'), onPress: () => void flow.openDineIn(table.id) },
        ]);
        break;
      case 'CLEANING':
        Alert.alert(tc('cleaningTitle'), tc('cleaningBody', { table: table.name }), [
          { text: tCommon('cancel'), style: 'cancel' },
          { text: tc('cleaningConfirm'), onPress: () => void flow.markCleaned(table.id) },
        ]);
        break;
      default:
        toast.info(tt('disabledTitle'), tt('disabledBody'));
    }
  }

  return (
    <Screen padded={false}>
      <View style={{ padding: space.lg, paddingBottom: space.sm, gap: space.sm }}>
        <Row style={{ justifyContent: 'space-between' }}>
          <View style={{ flex: 1 }}>
            <H1>{t('title')}</H1>
            {branch ? <P numberOfLines={1}>{branch.name}</P> : null}
          </View>
          <ConnectionDot />
        </Row>
        <Row style={{ flexWrap: 'wrap' }}>
          <Chip label={t('myOrders')} active={mine} onPress={() => setMine((v) => !v)} />
          {flow.canCreate ? (
            <Button
              small
              title={t('newTakeaway')}
              loading={flow.takeawayBusy}
              icon={<Ionicons name="bag-handle-outline" size={16} color={colors.accentText} />}
              onPress={() => void flow.newTakeaway()}
            />
          ) : null}
        </Row>
        {allFloors.length > 1 ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm }}>
            <Chip label={t('allFloors')} active={floorId === 'all'} onPress={() => setFloorId('all')} />
            {allFloors.map((f) => (
              <Chip key={f.id} label={f.name} active={floorId === f.id} onPress={() => setFloorId(f.id)} />
            ))}
          </ScrollView>
        ) : null}
        <Legend />
      </View>
      {isLoading ? (
        <Loading />
      ) : isError ? (
        <ErrorState message={t('loadError')} onRetry={() => refetch()} retryLabel={tCommon('retry')} />
      ) : (
        <ScrollView
          contentContainerStyle={{ padding: space.lg, paddingTop: space.sm, gap: space.lg }}
          refreshControl={
            <RefreshControl
              refreshing={isRefetching}
              onRefresh={() => {
                void refetch();
                void orders.refetch();
              }}
              tintColor={colors.accent}
            />
          }
        >
          {allFloors.length === 0 ? <P>{t('noFloors')}</P> : null}
          {visible.map((floor) => (
            <View key={floor.id} style={{ gap: space.sm }}>
              {allFloors.length > 1 ? (
                <Text style={{ color: colors.textMuted, fontWeight: '700', fontSize: 13, textTransform: 'uppercase' }}>
                  {floor.name}
                </Text>
              ) : null}
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
                {floor.tables.map((table) => (
                  <TableTile
                    key={table.id}
                    width={tileWidth}
                    table={table}
                    order={orders.ordersByTableId.get(table.id)}
                    busy={flow.isBusy(table.id)}
                    dimmed={mine && table.status === 'OCCUPIED' && !orders.ordersByTableId.get(table.id)}
                    onPress={() => onSelect(table)}
                  />
                ))}
              </View>
            </View>
          ))}
        </ScrollView>
      )}
    </Screen>
  );
}

function Legend() {
  const tt = useTranslations('table');
  return (
    <Row style={{ flexWrap: 'wrap', gap: space.md }}>
      {(['AVAILABLE', 'OCCUPIED', 'RESERVED', 'CLEANING'] as const).map((s) => (
        <Row key={s} style={{ gap: 6 }}>
          <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: tableStatusColor[s] }} />
          <Text style={{ color: colors.textMuted, fontSize: 12 }}>{tt(`status.${s}`)}</Text>
        </Row>
      ))}
    </Row>
  );
}

function TableTile({
  table,
  order,
  busy,
  dimmed,
  width,
  onPress,
}: {
  table: TableResponse;
  order?: OrderResponse;
  busy: boolean;
  dimmed?: boolean;
  width: number;
  onPress: () => void;
}) {
  const t = useTranslations('home');
  const tt = useTranslations('table');
  const { format } = useMoney();
  const color = tableStatusColor[table.status] ?? colors.textFaint;
  return (
    <Pressable
      onPress={onPress}
      disabled={busy}
      style={({ pressed }) => ({
        width,
        minHeight: 104,
        borderRadius: radii.lg,
        padding: space.sm,
        backgroundColor: `${color}1F`,
        borderWidth: 2,
        borderColor: color,
        opacity: dimmed ? 0.35 : pressed ? 0.75 : table.status === 'DISABLED' ? 0.5 : 1,
        justifyContent: 'space-between',
      })}
    >
      <Row style={{ justifyContent: 'space-between' }}>
        <Text style={{ color: colors.text, fontSize: 20, fontWeight: '800' }} numberOfLines={1}>
          {table.name}
        </Text>
        {busy ? <ActivityIndicator size="small" color={colors.text} /> : null}
      </Row>
      {order ? (
        <View>
          <Text style={{ color: colors.text, fontSize: 13, fontWeight: '700' }}>
            {t('orderNo', { number: order.orderNumber })} · {t('items', { count: order.items?.length ?? 0 })}
          </Text>
          <Text style={{ color: colors.text, fontSize: 13 }}>{format(order.totals.totalAmount)}</Text>
        </View>
      ) : (
        <Text style={{ color: colors.textMuted, fontSize: 12 }}>{t('seats', { count: table.seatCapacity })}</Text>
      )}
      <Text style={{ color, fontSize: 11, fontWeight: '800', textTransform: 'uppercase' }}>
        {tt(`status.${table.status}`)}
      </Text>
    </Pressable>
  );
}
