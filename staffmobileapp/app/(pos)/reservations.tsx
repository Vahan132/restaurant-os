import { useMemo, useState } from 'react';
import { Alert, FlatList, Linking, Pressable, RefreshControl, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useLocale, useTranslations } from '@/i18n';
import type { MissedCallResponse, ReservationResponse } from '@/api/generated/model';
import {
  actionsFor,
  useMissedCalls,
  useReservationActions,
  useReservationsForDay,
  ymd,
  type ReservationAction,
} from '@/lib/useReservations';
import { useTableNames } from '@/lib/tableNames';
import { useFloorPlan } from '@/lib/useFloorPlan';
import { useSettings } from '@/lib/useSettings';
import { useRealtimeMatch } from '@/lib/realtime/useRealtimeEvent';
import { Badge, Button, Card, Chip, ErrorState, H1, Loading, P, Row, Screen, Sheet } from '@/components/ui';
import { ReasonSheet } from '@/components/order/Sheets';
import { colors, radii, reservationStatusColor, space } from '@/theme';

const ACTION_VARIANT: Record<ReservationAction, 'primary' | 'secondary' | 'danger' | 'ghost' | 'success'> = {
  confirm: 'primary',
  arrive: 'secondary',
  seat: 'success',
  complete: 'primary',
  noShow: 'ghost',
  cancel: 'ghost',
};

/** Host view: the day's reservations + missed-call inbox. */
export default function ReservationsScreen() {
  const t = useTranslations('staff.reservations');
  const tc = useTranslations('staff.common');
  const router = useRouter();
  const locale = useLocale();
  const { data: settings } = useSettings();
  const [segment, setSegment] = useState<'list' | 'calls'>('list');
  const [dayOffset, setDayOffset] = useState(0);
  const [showDone, setShowDone] = useState(false);
  const date = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() + dayOffset);
    return d;
  }, [dayOffset]);
  const dateStr = ymd(date);

  const list = useReservationsForDay(dateStr);
  const calls = useMissedCalls();
  const actions = useReservationActions();
  const names = useTableNames();
  const [cancelling, setCancelling] = useState<ReservationResponse | null>(null);
  const [assigning, setAssigning] = useState<ReservationResponse | null>(null);

  // Any reservation.* / missed_call.* event → refresh.
  useRealtimeMatch(
    (e) => e.startsWith('reservation') || e.startsWith('missed'),
    () => actions.refresh(),
  );

  const rows = (list.data ?? []).filter(
    (r) => showDone || !['COMPLETED', 'CANCELLED', 'NO_SHOW'].includes(r.status),
  );
  const newCalls = calls.data ?? [];

  const dayLabel =
    dayOffset === 0
      ? t('today')
      : dayOffset === 1
        ? t('tomorrow')
        : date.toLocaleDateString(locale, { weekday: 'short', day: 'numeric', month: 'short' });

  function onAction(r: ReservationResponse, a: ReservationAction) {
    if (a === 'cancel') {
      setCancelling(r);
      return;
    }
    if (a === 'noShow') {
      Alert.alert(t('action.noShow'), r.customerName, [
        { text: tc('no'), style: 'cancel' },
        { text: tc('yes'), style: 'destructive', onPress: () => void actions.act(r, 'noShow') },
      ]);
      return;
    }
    void actions.act(r, a);
  }

  if (settings && settings.enableReservations === false) {
    return (
      <Screen>
        <H1>{t('title')}</H1>
        <P>{t('disabled')}</P>
      </Screen>
    );
  }

  return (
    <Screen padded={false}>
      <View style={{ padding: space.lg, paddingBottom: space.sm, gap: space.sm }}>
        <Row style={{ justifyContent: 'space-between' }}>
          <H1>{t('title')}</H1>
          <Button
            small
            title={t('new')}
            icon={<Ionicons name="add" size={18} color={colors.accentText} />}
            onPress={() => router.push({ pathname: '/reservations/new', params: { date: dateStr } })}
          />
        </Row>
        <Row>
          <Chip label={t('title')} active={segment === 'list'} onPress={() => setSegment('list')} />
          <Chip
            label={`${t('missedCalls')}${newCalls.length ? ` (${newCalls.length})` : ''}`}
            active={segment === 'calls'}
            onPress={() => setSegment('calls')}
          />
        </Row>
        {segment === 'list' ? (
          <Row style={{ justifyContent: 'space-between' }}>
            <Pressable onPress={() => setDayOffset((d) => d - 1)} hitSlop={10}>
              <Ionicons name="chevron-back" size={26} color={colors.text} />
            </Pressable>
            <Pressable onPress={() => setDayOffset(0)}>
              <Text style={{ color: colors.text, fontSize: 17, fontWeight: '700' }}>{dayLabel}</Text>
            </Pressable>
            <Pressable onPress={() => setDayOffset((d) => d + 1)} hitSlop={10}>
              <Ionicons name="chevron-forward" size={26} color={colors.text} />
            </Pressable>
          </Row>
        ) : null}
      </View>

      {segment === 'list' ? (
        list.isLoading ? (
          <Loading />
        ) : list.isError ? (
          <ErrorState message={t('noPermission')} onRetry={() => list.refetch()} retryLabel={tc('retry')} />
        ) : (
          <FlatList
            data={rows}
            keyExtractor={(r) => r.id}
            contentContainerStyle={{ padding: space.lg, paddingTop: 0, gap: space.sm }}
            refreshControl={
              <RefreshControl refreshing={list.isRefetching} onRefresh={() => list.refetch()} tintColor={colors.accent} />
            }
            ListEmptyComponent={<P>{t('empty')}</P>}
            ListFooterComponent={
              (list.data ?? []).length !== rows.length || showDone ? (
                <Chip
                  label={showDone ? '−' : `+ ${(list.data ?? []).length - rows.length}`}
                  onPress={() => setShowDone((v) => !v)}
                />
              ) : null
            }
            renderItem={({ item: r }) => (
              <ReservationCard
                r={r}
                tableName={r.tableId ? names.get(r.tableId) ?? null : null}
                busy={actions.busyId === r.id}
                onAction={(a) => onAction(r, a)}
                onAssign={() => setAssigning(r)}
                onEdit={() => router.push({ pathname: '/reservations/[id]', params: { id: r.id } })}
              />
            )}
          />
        )
      ) : calls.isLoading ? (
        <Loading />
      ) : (
        <FlatList
          data={newCalls}
          keyExtractor={(c) => c.id}
          contentContainerStyle={{ padding: space.lg, paddingTop: 0, gap: space.sm }}
          refreshControl={
            <RefreshControl refreshing={calls.isRefetching} onRefresh={() => calls.refetch()} tintColor={colors.accent} />
          }
          ListEmptyComponent={<P>{calls.isError ? t('noPermission') : t('missedEmpty')}</P>}
          renderItem={({ item: c }) => (
            <MissedCallCard
              c={c}
              busy={actions.busyId === c.id}
              onHandle={() => void actions.handleCall(c, 'handle')}
              onDismiss={() => void actions.handleCall(c, 'dismiss')}
              onBook={() =>
                router.push({
                  pathname: '/reservations/new',
                  params: { date: ymd(new Date()), phone: c.phoneNumber, name: c.callerName ?? '', callId: c.id },
                })
              }
            />
          )}
        />
      )}

      <ReasonSheet
        visible={cancelling !== null}
        title={t('cancelTitle')}
        body={cancelling?.customerName}
        confirmLabel={t('action.cancel')}
        onClose={() => setCancelling(null)}
        onSubmit={(reason) => {
          const r = cancelling;
          setCancelling(null);
          if (r) void actions.act(r, 'cancel', reason);
        }}
      />
      <AssignTableSheet
        reservation={assigning}
        onClose={() => setAssigning(null)}
        onPick={(tableId) => {
          const r = assigning;
          setAssigning(null);
          if (r) void actions.assignTable(r, tableId);
        }}
      />
    </Screen>
  );
}

function ReservationCard({
  r,
  tableName,
  busy,
  onAction,
  onAssign,
  onEdit,
}: {
  r: ReservationResponse;
  tableName: string | null;
  busy: boolean;
  onAction: (a: ReservationAction) => void;
  onAssign: () => void;
  onEdit: () => void;
}) {
  const t = useTranslations('staff.reservations');
  const locale = useLocale();
  const time = new Date(r.reservedAt).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
  const color = reservationStatusColor[r.status] ?? colors.textMuted;
  const terminal = ['COMPLETED', 'CANCELLED', 'NO_SHOW'].includes(r.status);
  return (
    <Card style={{ borderLeftWidth: 4, borderLeftColor: color, opacity: terminal ? 0.6 : 1 }}>
      <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <Pressable onPress={onEdit} style={{ flex: 1 }}>
          <Text style={{ color: colors.text, fontSize: 22, fontWeight: '800' }}>{time}</Text>
          <Text style={{ color: colors.text, fontSize: 17, fontWeight: '700' }}>{r.customerName}</Text>
          <P>
            {t('guests', { count: r.guestCount })} · {tableName ? `${t('table')} ${tableName}` : t('noTable')} ·{' '}
            {t(`sourceType.${r.source}`)}
          </P>
        </Pressable>
        <View style={{ alignItems: 'flex-end', gap: 8 }}>
          <Badge label={t(`status.${r.status}`)} color={color} />
          {r.customerPhone ? (
            <Pressable onPress={() => Linking.openURL(`tel:${r.customerPhone}`)} hitSlop={8}>
              <Row style={{ gap: 4 }}>
                <Ionicons name="call-outline" size={18} color={colors.accent} />
                <Text style={{ color: colors.accent, fontWeight: '600' }}>{t('call')}</Text>
              </Row>
            </Pressable>
          ) : null}
        </View>
      </Row>
      {r.notes || r.customerNote ? <Text style={{ color: colors.warn }}>“{r.customerNote || r.notes}”</Text> : null}
      {!terminal ? (
        <Row style={{ flexWrap: 'wrap' }}>
          {actionsFor(r.status).map((a) => (
            <Button
              key={a}
              small
              variant={ACTION_VARIANT[a]}
              title={t(`action.${a}`)}
              disabled={busy}
              onPress={() => onAction(a)}
            />
          ))}
          {r.status !== 'SEATED' ? (
            <Button small variant="ghost" title={tableName ? t('table') : t('assignTable')} disabled={busy} onPress={onAssign} />
          ) : null}
        </Row>
      ) : null}
    </Card>
  );
}

function MissedCallCard({
  c,
  busy,
  onHandle,
  onDismiss,
  onBook,
}: {
  c: MissedCallResponse;
  busy: boolean;
  onHandle: () => void;
  onDismiss: () => void;
  onBook: () => void;
}) {
  const t = useTranslations('staff.reservations');
  const locale = useLocale();
  return (
    <Card>
      <Row style={{ justifyContent: 'space-between' }}>
        <View style={{ flex: 1 }}>
          <Text style={{ color: colors.text, fontSize: 18, fontWeight: '800' }}>{c.phoneNumber}</Text>
          <P>
            {c.callerName || t('callerUnknown')} ·{' '}
            {new Date(c.occurredAt).toLocaleString(locale, { hour: '2-digit', minute: '2-digit', day: 'numeric', month: 'short' })}
          </P>
        </View>
        <Pressable onPress={() => Linking.openURL(`tel:${c.phoneNumber}`)} hitSlop={8}>
          <Ionicons name="call" size={26} color={colors.success} />
        </Pressable>
      </Row>
      <Row style={{ flexWrap: 'wrap' }}>
        <Button small title={t('book')} disabled={busy} onPress={onBook} />
        <Button small variant="secondary" title={t('handled')} disabled={busy} onPress={onHandle} />
        <Button small variant="ghost" title={t('dismiss')} disabled={busy} onPress={onDismiss} />
      </Row>
    </Card>
  );
}

function AssignTableSheet({
  reservation,
  onClose,
  onPick,
}: {
  reservation: ReservationResponse | null;
  onClose: () => void;
  onPick: (tableId: string | null) => void;
}) {
  const t = useTranslations('staff.reservations');
  const th = useTranslations('home');
  const { data: floors } = useFloorPlan();
  return (
    <Sheet visible={reservation !== null} onClose={onClose} title={t('assignTable')}>
      {reservation?.tableId ? <Button variant="ghost" title={t('clearTable')} onPress={() => onPick(null)} /> : null}
      {(floors ?? []).map((f) => (
        <View key={f.id} style={{ gap: space.sm }}>
          <Text style={{ color: colors.textMuted, fontWeight: '700' }}>{f.name}</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
            {f.tables
              .filter((tb) => tb.status !== 'DISABLED')
              .map((tb) => {
                const fits = !reservation || tb.seatCapacity >= reservation.guestCount;
                const current = reservation?.tableId === tb.id;
                return (
                  <Pressable
                    key={tb.id}
                    onPress={() => onPick(tb.id)}
                    style={{
                      minWidth: 80,
                      padding: space.md,
                      borderRadius: radii.md,
                      borderWidth: 2,
                      borderColor: current ? colors.accent : fits ? colors.success : colors.border,
                      alignItems: 'center',
                      opacity: fits ? 1 : 0.6,
                    }}
                  >
                    <Text style={{ color: colors.text, fontWeight: '800', fontSize: 16 }}>{tb.name}</Text>
                    <Text style={{ color: colors.textMuted, fontSize: 12 }}>{th('seats', { count: tb.seatCapacity })}</Text>
                  </Pressable>
                );
              })}
          </View>
        </View>
      ))}
    </Sheet>
  );
}
