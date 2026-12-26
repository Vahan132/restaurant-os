import { useEffect, useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslations } from '@/i18n';
import type { ApplyDiscountDtoType, OrderResponse } from '@/api/generated/model';
import { useMoney } from '@/lib/useMoney';
import { useFloorPlan } from '@/lib/useFloorPlan';
import { useActiveOrders } from '@/lib/useActiveOrders';
import { Button, Chip, Field, P, Row, Sheet } from '@/components/ui';
import { colors, radii, space } from '@/theme';

/** PERCENT entered as % (sent as basis points); FIXED entered in major units. */
export function DiscountSheet({
  order,
  visible,
  busy,
  onApply,
  onRemove,
  onClose,
}: {
  order: OrderResponse;
  visible: boolean;
  busy: boolean;
  onApply: (args: { type: ApplyDiscountDtoType; value: number }) => void;
  onRemove: () => void;
  onClose: () => void;
}) {
  const t = useTranslations('actions');
  const { format, toMinor } = useMoney();
  const [type, setType] = useState<ApplyDiscountDtoType>('PERCENT');
  const [valueStr, setValueStr] = useState('');
  useEffect(() => {
    if (visible) setValueStr('');
  }, [visible]);

  const subtotal = order.totals.subtotalAmount;
  const num = Number(valueStr.replace(',', '.'));
  const validNumber = Number.isFinite(num) && num > 0;
  let sendValue = 0;
  let preview = 0;
  let valid = false;
  if (type === 'PERCENT') {
    valid = validNumber && num <= 100;
    sendValue = Math.round(num * 100);
    preview = Math.round((subtotal * num) / 100);
  } else {
    const minor = toMinor(num);
    valid = validNumber && minor > 0;
    sendValue = minor;
    preview = Math.min(minor, subtotal);
  }
  const newTotal = Math.max(0, subtotal - preview) + order.totals.serviceFeeAmount;

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title={t('discount')}
      footer={
        <>
          <Button title={t('applyDiscount')} disabled={!valid} loading={busy} onPress={() => onApply({ type, value: sendValue })} />
          {order.discountType ? <Button title={t('removeDiscount')} variant="ghost" onPress={onRemove} /> : null}
        </>
      }
    >
      <Row>
        <Chip label={t('typePercent')} active={type === 'PERCENT'} onPress={() => setType('PERCENT')} />
        <Chip label={t('typeFixed')} active={type === 'FIXED'} onPress={() => setType('FIXED')} />
      </Row>
      <Field
        label={type === 'PERCENT' ? t('percentLabel') : t('amountLabel')}
        value={valueStr}
        onChangeText={setValueStr}
        keyboardType="decimal-pad"
        placeholder={type === 'PERCENT' ? '10' : '0'}
        autoFocus
      />
      {valid ? (
        <View style={{ gap: 4 }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <P>{t('discountPreview')}</P>
            <Text style={{ color: colors.success, fontWeight: '700' }}>−{format(preview)}</Text>
          </Row>
          <Row style={{ justifyContent: 'space-between' }}>
            <P>{t('newTotal')}</P>
            <Text style={{ color: colors.text, fontWeight: '800' }}>{format(newTotal)}</Text>
          </Row>
        </View>
      ) : null}
    </Sheet>
  );
}

export function MoveTableSheet({
  visible,
  currentTableId,
  busy,
  onPick,
  onClose,
}: {
  visible: boolean;
  currentTableId: string | null;
  busy: boolean;
  onPick: (tableId: string) => void;
  onClose: () => void;
}) {
  const t = useTranslations('actions');
  const { data: floors } = useFloorPlan();
  const { ordersByTableId } = useActiveOrders();
  const targets = useMemo(
    () =>
      (floors ?? []).map((floor) => ({
        floor,
        tables: floor.tables.filter(
          (tbl) => tbl.id !== currentTableId && tbl.status === 'AVAILABLE' && !ordersByTableId.has(tbl.id),
        ),
      })),
    [floors, currentTableId, ordersByTableId],
  );
  const hasAny = targets.some((g) => g.tables.length > 0);
  return (
    <Sheet visible={visible} onClose={onClose} title={t('moveTable')}>
      {!hasAny ? <P>{t('noTables')}</P> : null}
      {targets.map(({ floor, tables }) =>
        tables.length === 0 ? null : (
          <View key={floor.id} style={{ gap: space.sm }}>
            <Text style={{ color: colors.textMuted, fontWeight: '700' }}>{floor.name}</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
              {tables.map((tbl) => (
                <Pressable
                  key={tbl.id}
                  disabled={busy}
                  onPress={() => onPick(tbl.id)}
                  style={{
                    minWidth: 72,
                    padding: space.md,
                    borderRadius: radii.md,
                    borderWidth: 2,
                    borderColor: colors.success,
                    alignItems: 'center',
                  }}
                >
                  <Text style={{ color: colors.text, fontWeight: '800', fontSize: 16 }}>{tbl.name}</Text>
                </Pressable>
              ))}
            </View>
          </View>
        ),
      )}
    </Sheet>
  );
}

export function ReasonSheet({
  visible,
  title,
  body,
  confirmLabel,
  busy,
  onSubmit,
  onClose,
}: {
  visible: boolean;
  title: string;
  body?: string;
  confirmLabel: string;
  busy?: boolean;
  onSubmit: (reason: string) => void;
  onClose: () => void;
}) {
  const t = useTranslations('actions');
  const [reason, setReason] = useState('');
  useEffect(() => {
    if (visible) setReason('');
  }, [visible]);
  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title={title}
      footer={
        <Button
          title={confirmLabel}
          variant="danger"
          loading={busy}
          disabled={reason.trim().length < 2}
          onPress={() => onSubmit(reason.trim())}
        />
      }
    >
      {body ? <P>{body}</P> : null}
      <Field label={t('reasonLabel')} placeholder={t('reasonPlaceholder')} value={reason} onChangeText={setReason} autoFocus />
    </Sheet>
  );
}

export type ActionKey = 'discount' | 'move' | 'served' | 'cancel';

export function ActionsSheet({
  visible,
  onClose,
  onAction,
  can,
}: {
  visible: boolean;
  onClose: () => void;
  onAction: (a: ActionKey) => void;
  can: Record<ActionKey, boolean>;
}) {
  const t = useTranslations('actions');
  const ts = useTranslations('staff.order');
  const rows: { key: ActionKey; label: string; icon: keyof typeof Ionicons.glyphMap; color?: string }[] = [
    { key: 'discount', label: t('discount'), icon: 'pricetag-outline' },
    { key: 'move', label: t('moveTable'), icon: 'swap-horizontal-outline' },
    { key: 'served', label: t('markServed'), icon: 'checkmark-done-outline' },
    { key: 'cancel', label: t('cancelOrder'), icon: 'close-circle-outline', color: colors.danger },
  ];
  return (
    <Sheet visible={visible} onClose={onClose} title={ts('more')}>
      {rows
        .filter((r) => can[r.key])
        .map((r) => (
          <Pressable
            key={r.key}
            onPress={() => onAction(r.key)}
            style={({ pressed }) => ({
              flexDirection: 'row',
              alignItems: 'center',
              gap: space.md,
              padding: space.md,
              borderRadius: radii.md,
              backgroundColor: pressed ? colors.surfaceAlt : 'transparent',
            })}
          >
            <Ionicons name={r.icon} size={22} color={r.color ?? colors.text} />
            <Text style={{ color: r.color ?? colors.text, fontSize: 16, fontWeight: '600' }}>{r.label}</Text>
          </Pressable>
        ))}
    </Sheet>
  );
}
