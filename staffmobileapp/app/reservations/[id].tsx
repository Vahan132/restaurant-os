import { useState } from 'react';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslations } from '@/i18n';
import {
  reservationsControllerUpdate,
  useReservationsControllerGet,
} from '@/api/generated/reservations/reservations';
import { normalizeError } from '@/api/mutator';
import { toast } from '@/lib/toast';
import { ErrorState, Loading, Screen } from '@/components/ui';
import { ReservationForm, type ReservationFormValues } from '@/components/reservations/ReservationForm';

/** Edit an existing reservation (guest details, time, party size, notes). */
export default function EditReservationScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const t = useTranslations('staff.reservations');
  const tc = useTranslations('staff.common');
  const router = useRouter();
  const qc = useQueryClient();
  const q = useReservationsControllerGet(id, { query: { enabled: Boolean(id) } });
  const [submitting, setSubmitting] = useState(false);

  async function onSubmit(v: ReservationFormValues) {
    setSubmitting(true);
    try {
      await reservationsControllerUpdate(id, {
        customerName: v.customerName,
        guestCount: v.guestCount,
        reservedAt: v.reservedAt,
        durationMinutes: v.durationMinutes,
        ...(v.customerPhone ? { customerPhone: v.customerPhone } : {}),
        ...(v.customerEmail ? { customerEmail: v.customerEmail } : {}),
        notes: v.notes,
      });
      toast.success(t('saved'));
      void qc.invalidateQueries({ queryKey: ['reservations'] });
      router.back();
    } catch (e) {
      toast.error(t('failed'), normalizeError(e).message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      <Stack.Screen options={{ title: t('edit') }} />
      {q.isLoading ? (
        <Screen edges={['bottom']}><Loading /></Screen>
      ) : q.isError || !q.data ? (
        <Screen edges={['bottom']}>
          <ErrorState message={t('failed')} onRetry={() => q.refetch()} retryLabel={tc('retry')} />
        </Screen>
      ) : (
        <ReservationForm mode="edit" initial={q.data} submitting={submitting} onSubmit={onSubmit} />
      )}
    </>
  );
}
