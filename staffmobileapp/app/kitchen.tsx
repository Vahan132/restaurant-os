import { useEffect, useMemo, useState } from 'react';
import { FlatList, Pressable, RefreshControl, Text, View, useWindowDimensions } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useKeepAwake } from 'expo-keep-awake';
import { useTranslations } from '@/i18n';
import { useStationStore, ALL_STATIONS, type Station } from '@/stores/station';
import { useActiveBranch } from '@/lib/useBranches';
import { STAFF_PERMISSIONS, useHasPermission } from '@/lib/permissions';
import { usePermissionsRealtimeSync } from '@/lib/realtime/useFloorRealtimeSync';
import { useBoard, useTicketActions } from '@/lib/kds/useBoard';
import {
  isTicketAllReady,
  itemAgeLevel,
  ticketAgeLevel,
  ticketElapsedSeconds,
  type AgeLevel,
  type BoardTicket,
} from '@/lib/kds/ticket';
import { Button, Card, Centered, Chip, ErrorState, H1, H2, Loading, P, Row, Screen } from '@/components/ui';
import { ConnectionDot } from '@/components/ConnectionDot';
import { BrandLogo } from '@/components/BrandLogo';
import { colors, radii, space } from '@/theme';
import { useFeature } from '@/lib/useFeatures';

const AGE_COLOR: Record<AgeLevel, string> = {
  fresh: colors.success,
  aging: colors.warn,
  delayed: colors.danger,
};

function useNow(intervalMs = 1000): number {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}

function mmss(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

/** Kitchen display: one station's live ticket board. */
export default function KitchenScreen() {
  useKeepAwake();
  usePermissionsRealtimeSync();
  const t = useTranslations('staff.kitchen');
  const station = useStationStore((s) => s.station);
  const setStation = useStationStore((s) => s.setStation);
  // FEATURES-1: the kitchen display can be switched off for the account.
  const kdsOn = useFeature('KDS');
  const canKds = useHasPermission(STAFF_PERMISSIONS.KDS_ACCESS) && kdsOn;
  const router = useRouter();

  if (!canKds) {
    return (
      <Screen>
        <Centered>
          <Ionicons name="lock-closed-outline" size={48} color={colors.textMuted} />
          <H2>{kdsOn ? t('noAccess') : t('featureOff')}</H2>
          <P style={{ textAlign: 'center' }}>{kdsOn ? t('noAccessBody') : t('featureOffBody')}</P>
          <Button variant="secondary" title={t('settings')} onPress={() => router.push('/settings')} />
        </Centered>
      </Screen>
    );
  }

  if (!station) {
    return (
      <Screen scroll>
        <BrandLogo height={24} />
        <H1>{t('pickStation')}</H1>
        <P>{t('pickStationHint')}</P>
        {ALL_STATIONS.map((s) => (
          <Card key={s} onPress={() => setStation(s)}>
            <H2>{t(`station.${s}`)}</H2>
          </Card>
        ))}
      </Screen>
    );
  }

  return <Board station={station} />;
}

function Board({ station }: { station: Station }) {
  const t = useTranslations('staff.kitchen');
  const tc = useTranslations('staff.common');
  const router = useRouter();
  const branch = useActiveBranch();
  const board = useBoard(station);
  const actions = useTicketActions(station);
  const now = useNow();
  const { width } = useWindowDimensions();
  const [bumped, setBumped] = useState<Set<string>>(new Set());
  const [showBumped, setShowBumped] = useState(false);

  // Forget bumps for tickets that left the board.
  useEffect(() => {
    const keys = new Set(board.tickets.map((x) => x.key));
    setBumped((prev) => {
      const next = new Set([...prev].filter((k) => keys.has(k)));
      return next.size === prev.size ? prev : next;
    });
  }, [board.tickets]);

  const visible = useMemo(
    () => board.tickets.filter((x) => showBumped || !bumped.has(x.key)),
    [board.tickets, bumped, showBumped],
  );
  const columns = width >= 1200 ? 4 : width >= 900 ? 3 : width >= 600 ? 2 : 1;

  return (
    <Screen padded={false}>
      <Row style={{ padding: space.md, justifyContent: 'space-between' }}>
        <View>
          <Text style={{ color: colors.text, fontSize: 22, fontWeight: '800' }}>{t(`station.${station}`)}</Text>
          {branch ? <P>{branch.name}</P> : null}
        </View>
        <Row style={{ gap: space.md }}>
          {bumped.size > 0 ? (
            <Chip label={t('showBumped', { count: bumped.size })} active={showBumped} onPress={() => setShowBumped((v) => !v)} />
          ) : null}
          <ConnectionDot />
          <Pressable onPress={() => router.push('/settings')} hitSlop={10}>
            <Ionicons name="settings-outline" size={26} color={colors.text} />
          </Pressable>
        </Row>
      </Row>
      {board.isLoading ? (
        <Loading />
      ) : board.isError ? (
        <ErrorState message={t('loadError')} onRetry={() => board.refetch()} retryLabel={tc('retry')} />
      ) : (
        <FlatList
          key={columns}
          data={visible}
          numColumns={columns}
          keyExtractor={(x) => x.key}
          columnWrapperStyle={columns > 1 ? { gap: space.md } : undefined}
          contentContainerStyle={{ padding: space.md, paddingTop: 0, gap: space.md, flexGrow: 1 }}
          refreshControl={<RefreshControl refreshing={board.isRefetching} onRefresh={() => board.refetch()} tintColor={colors.accent} />}
          ListEmptyComponent={
            <Centered>
              <Ionicons name="checkmark-done-circle-outline" size={64} color={colors.success} />
              <P>{t('empty')}</P>
            </Centered>
          }
          renderItem={({ item }) => (
            <View style={{ flex: 1 / columns }}>
              <TicketCard
                ticket={item}
                now={now}
                pending={actions.pending}
                onStart={actions.startItem}
                onReady={actions.readyItem}
                onOrderReady={actions.readyOrder}
                onBump={() => setBumped((s) => new Set(s).add(item.key))}
              />
            </View>
          )}
        />
      )}
    </Screen>
  );
}

function TicketCard({
  ticket,
  now,
  pending,
  onStart,
  onReady,
  onOrderReady,
  onBump,
}: {
  ticket: BoardTicket;
  now: number;
  pending: Set<string>;
  onStart: (itemId: string) => void;
  onReady: (itemId: string) => void;
  onOrderReady: (orderId: string) => void;
  onBump: () => void;
}) {
  const t = useTranslations('staff.kitchen');
  const tb = useTranslations('kds.board');
  const age = ticketAgeLevel(ticket, now);
  const allReady = isTicketAllReady(ticket);
  const color = allReady ? colors.success : AGE_COLOR[age];
  return (
    <View
      style={{
        backgroundColor: colors.surface,
        borderRadius: radii.lg,
        borderWidth: 2,
        borderColor: color,
        overflow: 'hidden',
      }}
    >
      <View style={{ backgroundColor: `${color}33`, padding: space.md, gap: 2 }}>
        <Row style={{ justifyContent: 'space-between' }}>
          <Text style={{ color: colors.text, fontSize: 20, fontWeight: '800' }}>
            {ticket.tableName ? t('table', { name: ticket.tableName }) : t('takeaway')}
          </Text>
          <Text style={{ color, fontSize: 20, fontWeight: '800', fontVariant: ['tabular-nums'] }}>
            {mmss(ticketElapsedSeconds(ticket, now))}
          </Text>
        </Row>
        <P>
          {t('order', { number: ticket.orderNumber })}
          {ticket.waiterName ? ` · ${ticket.waiterName}` : ''}
        </P>
        {ticket.orderNote ? <Text style={{ color: colors.warn, fontWeight: '600' }}>“{ticket.orderNote}”</Text> : null}
      </View>
      <View style={{ padding: space.sm, gap: space.sm }}>
        {ticket.items.map((item) => {
          const busy = pending.has(item.orderItemId);
          const ic = item.status === 'READY' ? colors.success : AGE_COLOR[itemAgeLevel(item, now)];
          return (
            <View
              key={item.orderItemId}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: space.sm,
                padding: space.sm,
                borderRadius: radii.md,
                backgroundColor: colors.surfaceAlt,
                opacity: item.status === 'READY' ? 0.6 : 1,
              }}
            >
              <View style={{ width: 4, alignSelf: 'stretch', borderRadius: 2, backgroundColor: ic }} />
              <View style={{ flex: 1 }}>
                <Text
                  style={{
                    color: colors.text,
                    fontSize: 17,
                    fontWeight: '800',
                    textDecorationLine: item.status === 'READY' ? 'line-through' : 'none',
                  }}
                >
                  {item.quantity} × {item.name}
                </Text>
                {item.modifiers.length ? (
                  <Text style={{ color: colors.textMuted }}>{item.modifiers.map((m) => m.name).join(', ')}</Text>
                ) : null}
                {item.note ? <Text style={{ color: colors.warn, fontWeight: '600' }}>“{item.note}”</Text> : null}
                <Text style={{ color: ic, fontSize: 12, fontWeight: '700' }}>{tb(`status.${item.status}`)}</Text>
              </View>
              {item.status === 'SENT' ? (
                <Button small variant="secondary" title={t('start')} loading={busy} onPress={() => onStart(item.orderItemId)} />
              ) : item.status === 'PREPARING' ? (
                <Button small variant="success" title={t('ready')} loading={busy} onPress={() => onReady(item.orderItemId)} />
              ) : (
                <Ionicons name="checkmark-circle" size={28} color={colors.success} />
              )}
            </View>
          );
        })}
        {allReady ? (
          <Button variant="secondary" title={t('bump')} onPress={onBump} />
        ) : (
          <Button
            variant="success"
            title={t('allReady')}
            loading={pending.has(ticket.orderId)}
            onPress={() => onOrderReady(ticket.orderId)}
          />
        )}
      </View>
    </View>
  );
}
