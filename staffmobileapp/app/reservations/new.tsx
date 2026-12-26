import { useState } from 'react';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslations } from '@/i18n';
import {
  missedCallsControllerCreateReservation,
  reservationsControllerCreate,
} from '@/api/generated/reservations/reservations';
import { normalizeError } from '@/api/mutator';
import { toast } from '@/lib/toast';
import { ReservationForm, type ReservationFormValues } from '@/components/reservations/ReservationForm';

/** New reservation (optionally from a missed call). */
export default function NewReservationScreen() {
  const t = useTranslations('staff.reservations');
  const router = useRouter();
  const qc = useQueryClient();
  const params = useLocalSearchParams<{ date?: string; phone?: string; name?: string; callId?: string }>();
  const [submitting, setSubmitting] = useState(false);
  const fromCall = Boolean(params.callId);

  async function onSubmit(v: ReservationFormValues) {
    setSubmitting(true);
    try {
      if (fromCall && params.callId) {
        await missedCallsControllerCreateReservation(params.callId, {
          customerName: v.customerName,
          guestCount: v.guestCount,
          reservedAt: v.reservedAt,
          ...(v.notes ? { customerNote: v.notes } : {}),
        });
      } else {
        await reservationsControllerCreate({
          customerName: v.customerName,
          guestCount: v.guestCount,
          reservedAt: v.reservedAt,
          durationMinutes: v.durationMinutes,
          status: v.confirmNow ? 'CONFIRMED' : 'PENDING',
          customerPhone: v.customerPhone,
          ...(v.customerEmail ? { customerEmail: v.customerEmail } : {}),
          ...(v.tableId ? { tableId: v.tableId } : {}),
          ...(v.notes ? { notes: v.notes } : {}),
        });
      }
      toast.success(t('created'));
      void qc.invalidateQueries({ queryKey: ['reservations'] });
      void qc.invalidateQueries({ queryKey: ['missedCalls'] });
      router.back();
    } catch (e) {
      toast.error(t('failed'), normalizeError(e).message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      <Stack.Screen options={{ title: t('new'), presentation: 'modal' }} />
      <ReservationForm
        mode={fromCall ? 'fromCall' : 'create'}
        initialDate={params.date}
        initialName={params.name}
        initialPhone={params.phone}
        hidePhone={fromCall}
        submitting={submitting}
        onSubmit={onSubmit}
      />
    </>
  );
}
