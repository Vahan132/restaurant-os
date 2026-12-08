import { Alert, Text, View } from 'react-native';
import { useTranslations } from '@/i18n';
import type { ApiError } from '@/api/mutator';
import type { TableResponse } from '@/api/generated/model';
import { Button, Row } from '@/components/ui';
import { useFeature } from '@/lib/useFeatures';
import { useFloorPlan } from '@/lib/useFloorPlan';
import { PERMISSIONS, useEffectivePermissions } from '@/lib/permissions';
import { toast } from '@/lib/toast';
import { useMoney } from '@/lib/useMoney';
import {
  elapsedLabel,
  isRoom,
  liveHours,
  roomGrace,
  roomRate,
  useNow,
  useRoomTimerActions,
  useRoomTimers,
} from '@/lib/useRoomTimers';
import { colors, radii, space } from '@/theme';

/** ROOMS-1: the room clock for an order's table — nothing for plain tables. */
export function RoomTimerForTable({ tableId, flush }: { tableId?: string | null; flush?: boolean }) {
  const roomsOn = useFeature('ROOMS');
  const { data: floors } = useFloorPlan();
  if (!roomsOn || !tableId || !floors) return null;
  const table = floors.flatMap((f) => f.tables).find((tb) => tb.id === tableId);
  if (!table || !isRoom(table)) return null;
  return <RoomTimerBar table={table} flush={flush} />;
}

/**
 * ROOMS-1 — elapsed time, hours so far and amount of an hourly room. Stop adds
 * the time to the room's bill; Start begins a new run on the same bill.
 */
export function RoomTimerBar({ table, flush }: { table: TableResponse; flush?: boolean }) {
  const t = useTranslations('rooms');
  const tc = useTranslations('common');
  const { format } = useMoney();
  const now = useNow(15_000);
  const perms = useEffectivePermissions();
  const { byTable } = useRoomTimers();
  const actions = useRoomTimerActions();
  const timer = byTable.get(table.id);
  const busy = actions.start.isPending || actions.stop.isPending || actions.discard.isPending;
  const rate = timer?.hourlyRateAmount ?? roomRate(table);
  const hours = timer ? liveHours(timer.startedAt, timer.graceMinutes, now) : 0;
  const grace = timer?.graceMinutes ?? roomGrace(table);

  async function run(kind: 'start' | 'stop' | 'discard') {
    try {
      const r = await actions[kind].mutateAsync(table.id);
      if (kind === 'stop') toast.success(t('stopped', { hours: r.hours, amount: format(r.amount) }));
      else if (kind === 'start') toast.success(t('started'));
      else toast.info(t('discarded'));
    } catch (e) {
      toast.error(t('failed'), (e as ApiError)?.message);
    }
  }

  function confirmStop() {
    Alert.alert(t('stopTitle'), t('stopBody', { hours, amount: format(hours * rate) }), [
      { text: tc('cancel'), style: 'cancel' },
      { text: t('stop'), onPress: () => void run('stop') },
    ]);
  }

  function confirmDiscard() {
    Alert.alert(t('discardTitle'), t('discardBody'), [
      { text: tc('cancel'), style: 'cancel' },
      { text: t('discard'), style: 'destructive', onPress: () => void run('discard') },
    ]);
  }

  return (
    <View
      style={{
        marginHorizontal: flush ? 0 : space.lg,
        marginTop: flush ? 0 : space.sm,
        padding: space.md,
        borderRadius: radii.lg,
        borderWidth: 1,
        borderColor: timer ? colors.warn : colors.border,
        backgroundColor: timer ? colors.warnMuted : colors.surface,
        gap: space.sm,
      }}
    >
      {timer ? (
        <View>
          <Text style={{ color: colors.text, fontSize: 22, fontWeight: '800', fontVariant: ['tabular-nums'] }}>
            ⏱ {elapsedLabel(timer.startedAt, now)}{'  '}
            <Text style={{ color: colors.warn, fontSize: 16 }}>
              {t('hoursSoFar', { count: hours })} · {format(hours * rate)}
            </Text>
          </Text>
          <Text style={{ color: colors.textMuted, fontSize: 12 }}>
            {t('rateLine', {
              rate: format(rate),
              since: new Date(timer.startedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
            })}
            {grace > 0 ? ` · ${t('grace', { minutes: grace })}` : ''}
          </Text>
        </View>
      ) : (
        <View>
          <Text style={{ color: colors.text, fontSize: 16, fontWeight: '700' }}>{t('notRunning')}</Text>
          <Text style={{ color: colors.textMuted, fontSize: 12 }}>
            {t('rateOnly', { rate: format(rate) })}
            {grace > 0 ? ` · ${t('grace', { minutes: grace })}` : ''}
          </Text>
        </View>
      )}
      <Row style={{ flexWrap: 'wrap' }}>
        {timer ? (
          <>
            {perms.includes(PERMISSIONS.ORDER_EDIT) ? (
              <Button small variant="primary" title={t('stop')} loading={busy} onPress={confirmStop} />
            ) : null}
            {perms.includes(PERMISSIONS.ORDER_CANCEL) ? (
              <Button small variant="ghost" title={t('discard')} disabled={busy} onPress={confirmDiscard} />
            ) : null}
          </>
        ) : perms.includes(PERMISSIONS.ORDER_CREATE) ? (
          <Button small variant="success" title={t('start')} loading={busy} onPress={() => void run('start')} />
        ) : null}
      </Row>
    </View>
  );
}
