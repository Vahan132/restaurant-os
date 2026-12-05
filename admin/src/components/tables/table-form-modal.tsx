'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';

import {
  useTablesControllerCreate,
  useTablesControllerUpdate,
} from '@/api/generated/tables/tables';
import type { FloorResponse, TableResponse } from '@/api/generated/model';
import { Button } from '@/components/ui/button';
import { Field, inputClass } from '@/components/ui/form';
import { Modal } from '@/components/ui/modal';
import { getErrorMessage } from '@/lib/api-error';
import { useFeatures } from '@/lib/features/use-features';
import { useVenueWords } from '@/lib/features/venue';
import { minorToInput, toMinor } from '@/lib/money';
import { useRestaurant } from '@/lib/restaurant/use-restaurant';
import { roomOf } from '@/lib/tables/room';
import { useTablesInvalidation } from '@/lib/tables/use-tables-data';
import { toast } from '@/stores/toast';

export function TableFormModal({
  open,
  table,
  floors,
  defaultFloorId,
  onClose,
}: {
  open: boolean;
  table?: TableResponse | null;
  floors: FloorResponse[];
  defaultFloorId: string;
  onClose: () => void;
}) {
  const t = useTranslations('tables');
  const tc = useTranslations('common');
  const invalidate = useTablesInvalidation();
  const isEdit = !!table;

  const [name, setName] = useState(table?.name ?? '');
  const [floorId, setFloorId] = useState(table?.floorId ?? defaultFloorId);
  const [seatCapacity, setSeatCapacity] = useState(String(table?.seatCapacity ?? 2));
  const [qrIdentifier, setQrIdentifier] = useState(table?.qrIdentifier ?? '');
  // ROOMS-1: a room is rented by the hour (charged per started hour).
  const features = useFeatures();
  const currency = useRestaurant().data?.currency ?? 'AMD';
  const initialRoom = roomOf(table);
  // BIZTYPE-1: entertainment venues create timed rooms/stations by default.
  const venue = useVenueWords();
  const [kind, setKind] = useState<'TABLE' | 'ROOM'>(
    table ? initialRoom.kind : venue.type === 'ENTERTAINMENT' && features.has('ROOMS') ? 'ROOM' : 'TABLE',
  );
  const [rate, setRate] = useState(
    initialRoom.hourlyRateAmount !== null
      ? minorToInput(initialRoom.hourlyRateAmount, currency)
      : '',
  );
  const [grace, setGrace] = useState(String(initialRoom.graceMinutes));
  const [adgCode, setAdgCode] = useState(initialRoom.timeAdgCode ?? '');
  const [dep, setDep] = useState(initialRoom.timeDep ?? '');
  const roomsOn = features.has('ROOMS') || initialRoom.kind === 'ROOM';
  const [errors, setErrors] = useState<{
    name?: string;
    seats?: string;
    rate?: string;
    grace?: string;
  }>({});

  const create = useTablesControllerCreate();
  const update = useTablesControllerUpdate();
  const submitting = create.isPending || update.isPending;

  const submit = async () => {
    const next: { name?: string; seats?: string; rate?: string; grace?: string } = {};
    if (!name.trim()) next.name = t('validation.required');
    const seats = Number(seatCapacity);
    if (!Number.isInteger(seats) || seats < 1) next.seats = t('validation.minSeats');
    const rateMinor = kind === 'ROOM' ? toMinor(rate, currency) : null;
    const graceMin = Number(grace);
    if (kind === 'ROOM') {
      if (rate.trim() === '' || rateMinor === null) next.rate = t('room.rateRequired');
      if (!Number.isInteger(graceMin) || graceMin < 0 || graceMin > 59)
        next.grace = t('room.graceRange');
    }
    setErrors(next);
    if (Object.keys(next).length > 0) return;

    // Sent alongside the generated DTO fields (the client predates them).
    const roomData =
      kind === 'ROOM'
        ? {
            kind,
            hourlyRateAmount: rateMinor ?? 0,
            graceMinutes: graceMin,
            ...(adgCode.trim() ? { timeAdgCode: adgCode.trim() } : {}),
            ...(dep.trim() ? { timeDep: dep.trim() } : {}),
          }
        : isEdit && initialRoom.kind === 'ROOM'
          ? { kind }
          : {};

    try {
      if (isEdit && table) {
        await update.mutateAsync({
          id: table.id,
          data: {
            name: name.trim(),
            floorId,
            seatCapacity: seats,
            qrIdentifier: qrIdentifier.trim() || undefined,
            ...roomData,
          },
        });
        toast.success(t('toast.tableUpdated'));
      } else {
        await create.mutateAsync({
          data: {
            name: name.trim(),
            floorId,
            seatCapacity: seats,
            qrIdentifier: qrIdentifier.trim() || undefined,
            ...roomData,
          },
        });
        toast.success(t('toast.tableCreated'));
      }
      await invalidate();
      onClose();
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };

  return (
    <Modal
      open={open}
      title={isEdit ? venue.w('editTable') : venue.w('addTable')}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={submitting}>
            {tc('cancel')}
          </Button>
          <Button variant="primary" onClick={submit} disabled={submitting}>
            {isEdit ? tc('save') : tc('create')}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        {roomsOn && (
          <div className="inline-flex overflow-hidden rounded-md border border-gray-300">
            {(['TABLE', 'ROOM'] as const).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setKind(k)}
                className={`px-4 py-1.5 text-sm font-medium ${
                  kind === k ? 'bg-brand text-brand-fg' : 'bg-white text-gray-700 hover:bg-gray-50'
                }`}
              >
                {t(`room.kind.${k}`)}
              </button>
            ))}
          </div>
        )}
        <Field label={venue.w('tableName')} required error={errors.name}>
          <input className={inputClass} value={name} onChange={(e) => setName(e.target.value)} autoFocus />
        </Field>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label={t('floor')}>
            <select
              className={inputClass}
              value={floorId}
              onChange={(e) => setFloorId(e.target.value)}
            >
              {floors.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label={venue.w('seatCapacity')} required error={errors.seats}>
            <input
              type="number"
              min={1}
              className={inputClass}
              value={seatCapacity}
              onChange={(e) => setSeatCapacity(e.target.value)}
            />
          </Field>
        </div>
        <Field label={t('qrIdentifier')}>
          <input
            className={inputClass}
            value={qrIdentifier}
            onChange={(e) => setQrIdentifier(e.target.value)}
          />
          <span className="mt-1 block text-xs text-gray-500">{t('qrHint')}</span>
        </Field>
        {kind === 'ROOM' && (
          <div className="space-y-3 rounded-md border border-gray-200 bg-gray-50 p-3">
            <p className="text-xs text-gray-600">{t('room.hint')}</p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label={t('room.rate', { currency })} required error={errors.rate}>
                <input
                  type="number"
                  min={0}
                  step="any"
                  inputMode="decimal"
                  className={inputClass}
                  value={rate}
                  onChange={(e) => setRate(e.target.value)}
                />
              </Field>
              <Field label={t('room.grace')} error={errors.grace}>
                <input
                  type="number"
                  min={0}
                  max={59}
                  className={inputClass}
                  value={grace}
                  onChange={(e) => setGrace(e.target.value)}
                />
              </Field>
            </div>
            <span className="block text-xs text-gray-500">{t('room.graceHint')}</span>
            {features.has('FISCAL_HDM') && (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Field label={t('room.adgCode')}>
                  <input
                    className={inputClass}
                    value={adgCode}
                    onChange={(e) => setAdgCode(e.target.value)}
                  />
                </Field>
                <Field label={t('room.dep')}>
                  <input className={inputClass} value={dep} onChange={(e) => setDep(e.target.value)} />
                </Field>
              </div>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}
