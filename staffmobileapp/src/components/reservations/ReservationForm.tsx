import { useMemo, useState } from 'react';
import { Pressable, Switch, Text, View } from 'react-native';
import { useTranslations } from '@/i18n';
import type { ReservationResponse } from '@/api/generated/model';
import { useFloorPlan } from '@/lib/useFloorPlan';
import { Button, Chip, Field, P, Row, Screen } from '@/components/ui';
import { QtyStepper } from '@/components/order/QtyStepper';
import { colors, radii, space } from '@/theme';

export interface ReservationFormValues {
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  guestCount: number;
  reservedAt: string; // ISO
  durationMinutes: number;
  tableId: string | null;
  notes: string;
  confirmNow: boolean;
}

const pad = (n: number) => String(n).padStart(2, '0');

/** Shared create/edit form for host reservations. */
export function ReservationForm({
  initial,
  initialDate,
  initialName,
  initialPhone,
  mode,
  submitting,
  onSubmit,
  hidePhone,
}: {
  initial?: ReservationResponse;
  initialDate?: string;
  initialName?: string;
  initialPhone?: string;
  mode: 'create' | 'edit' | 'fromCall';
  submitting: boolean;
  onSubmit: (v: ReservationFormValues) => void;
  hidePhone?: boolean;
}) {
  const t = useTranslations('staff.reservations');
  const th = useTranslations('home');
  const { data: floors } = useFloorPlan();

  const start = useMemo(() => {
    if (initial) return new Date(initial.reservedAt);
    const d = new Date();
    if (initialDate) {
      const [y, m, day] = initialDate.split('-').map(Number);
      if (y && m && day) d.setFullYear(y, m - 1, day);
    }
    // Next half hour.
    d.setMinutes(d.getMinutes() < 30 ? 30 : 60, 0, 0);
    return d;
  }, [initial, initialDate]);

  const [name, setName] = useState(initial?.customerName ?? initialName ?? '');
  const [phone, setPhone] = useState(initial?.customerPhone ?? initialPhone ?? '');
  const [email, setEmail] = useState(initial?.customerEmail ?? '');
  const [guests, setGuests] = useState(initial?.guestCount ?? 2);
  const [date, setDate] = useState(`${start.getFullYear()}-${pad(start.getMonth() + 1)}-${pad(start.getDate())}`);
  const [time, setTime] = useState(`${pad(start.getHours())}:${pad(start.getMinutes())}`);
  const [duration, setDuration] = useState(String(initial?.durationMinutes ?? 120));
  const [tableId, setTableId] = useState<string | null>(initial?.tableId ?? null);
  const [notes, setNotes] = useState(initial?.notes ?? '');
  const [confirmNow, setConfirmNow] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const quickTimes = ['12:00', '13:00', '14:00', '18:00', '19:00', '20:00', '21:00'];

  function submit() {
    setError(null);
    if (!name.trim()) return setError(t('requiredName'));
    if (mode !== 'fromCall' && phone.trim().length < 5) return setError(t('requiredPhone'));
    const dm = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date.trim());
    if (!dm) return setError(t('invalidDate'));
    const tm = /^(\d{1,2}):(\d{2})$/.exec(time.trim());
    if (!tm || Number(tm[1]) > 23 || Number(tm[2]) > 59) return setError(t('invalidTime'));
    const when = new Date(Number(dm[1]), Number(dm[2]) - 1, Number(dm[3]), Number(tm[1]), Number(tm[2]), 0, 0);
    onSubmit({
      customerName: name.trim(),
      customerPhone: phone.trim(),
      customerEmail: email.trim(),
      guestCount: guests,
      reservedAt: when.toISOString(),
      durationMinutes: Math.max(15, Number(duration) || 120),
      tableId,
      notes: notes.trim(),
      confirmNow,
    });
  }

  return (
    <Screen scroll edges={['bottom']}>
      <Field label={t('name')} value={name} onChangeText={setName} autoCapitalize="words" />
      {!hidePhone ? (
        <Field label={t('phone')} value={phone} onChangeText={setPhone} keyboardType="phone-pad" />
      ) : (
        <P>{phone}</P>
      )}
      {mode !== 'fromCall' ? (
        <Field
          label={t('email')}
          value={email}
          onChangeText={setEmail}
          keyboardType="email-address"
          autoCapitalize="none"
        />
      ) : null}
      <Row style={{ justifyContent: 'space-between' }}>
        <Text style={{ color: colors.textMuted, fontWeight: '700' }}>{t('guestCount')}</Text>
        <QtyStepper value={guests} onChange={setGuests} />
      </Row>
      <Row>
        <View style={{ flex: 1 }}>
          <Field label={t('date')} value={date} onChangeText={setDate} placeholder="2026-11-27" />
        </View>
        <View style={{ flex: 1 }}>
          <Field label={t('time')} value={time} onChangeText={setTime} placeholder="19:30" keyboardType="numbers-and-punctuation" />
        </View>
      </Row>
      <Row style={{ flexWrap: 'wrap' }}>
        {quickTimes.map((qt) => (
          <Chip key={qt} label={qt} active={time === qt} onPress={() => setTime(qt)} />
        ))}
      </Row>
      {mode !== 'fromCall' ? (
        <Field label={t('duration')} value={duration} onChangeText={setDuration} keyboardType="number-pad" />
      ) : null}
      {mode === 'create' ? (
        <View style={{ gap: space.sm }}>
          <Text style={{ color: colors.textMuted, fontWeight: '700' }}>{t('table')}</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
            <Pressable
              onPress={() => setTableId(null)}
              style={[tileStyle, { borderColor: tableId === null ? colors.accent : colors.border }]}
            >
              <Text style={{ color: colors.text, fontWeight: '700' }}>{t('noTable')}</Text>
            </Pressable>
            {(floors ?? [])
              .flatMap((f) => f.tables)
              .filter((tb) => tb.status !== 'DISABLED')
              .map((tb) => (
                <Pressable
                  key={tb.id}
                  onPress={() => setTableId(tb.id)}
                  style={[
                    tileStyle,
                    {
                      borderColor: tableId === tb.id ? colors.accent : colors.border,
                      opacity: tb.seatCapacity >= guests ? 1 : 0.5,
                    },
                  ]}
                >
                  <Text style={{ color: colors.text, fontWeight: '800' }}>{tb.name}</Text>
                  <Text style={{ color: colors.textMuted, fontSize: 11 }}>{th('seats', { count: tb.seatCapacity })}</Text>
                </Pressable>
              ))}
          </View>
        </View>
      ) : null}
      <Field label={mode === 'fromCall' ? t('customerNote') : t('notes')} value={notes} onChangeText={setNotes} multiline />
      {mode === 'create' ? (
        <Row style={{ justifyContent: 'space-between' }}>
          <Text style={{ color: colors.text, fontSize: 16 }}>{t('confirmNow')}</Text>
          <Switch value={confirmNow} onValueChange={setConfirmNow} trackColor={{ true: colors.accent }} />
        </Row>
      ) : null}
      {error ? <Text style={{ color: colors.danger }}>{error}</Text> : null}
      <Button title={t('save')} loading={submitting} onPress={submit} />
    </Screen>
  );
}

const tileStyle = {
  minWidth: 70,
  paddingVertical: 10,
  paddingHorizontal: 12,
  borderRadius: radii.md,
  borderWidth: 2,
  alignItems: 'center' as const,
};
