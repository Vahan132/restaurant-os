import { useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslations } from '@/i18n';
import type { OrderItemResponse, OrderResponse } from '@/api/generated/model';
import { isItemEditable, visibleItems, hasUnsentItems } from '@/lib/orders';
import { useMoney } from '@/lib/useMoney';
import { Badge, Button, Divider, Field, P, Row } from '@/components/ui';
import { QtyStepper } from './QtyStepper';
import { colors, radii, space } from '@/theme';

const ITEM_STATUS_COLOR: Record<string, string> = {
  NEW: colors.textMuted,
  SENT: colors.info,
  PREPARING: colors.warn,
  READY: colors.success,
  SERVED: colors.textFaint,
  CANCELLED: colors.danger,
};

/** Current order: line items, note, totals, send-to-kitchen and checkout. */
export function OrderPane({
  order,
  builder,
  canCancel,
  onCancelItem,
  onCheckout,
  readOnly,
}: {
  order: OrderResponse;
  builder: {
    edit: (itemId: string, data: { quantity?: number; note?: string }) => Promise<void>;
    remove: (itemId: string) => Promise<void>;
    setNote: (note: string) => Promise<void>;
    sendToKitchen: () => Promise<void>;
    itemBusy: (id: string) => boolean;
    sending: boolean;
    canEdit: boolean;
  };
  canCancel: boolean;
  onCancelItem: (item: OrderItemResponse) => void;
  onCheckout: () => void;
  readOnly: boolean;
}) {
  const t = useTranslations('builder');
  const ta = useTranslations('actions');
  const ti = useTranslations('itemStatus');
  const { format } = useMoney();
  const items = visibleItems(order);
  const [note, setNote] = useState(order.note ?? '');
  const [editingNote, setEditingNote] = useState(false);

  useEffect(() => {
    if (!editingNote) setNote(order.note ?? '');
  }, [order.note, editingNote]);

  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={{ gap: space.sm, paddingBottom: space.lg }} keyboardShouldPersistTaps="handled">
        {items.length === 0 ? <P style={{ textAlign: 'center', marginTop: space.xl }}>{t('emptyOrder')}</P> : null}
        {items.map((item) => {
          const editable = isItemEditable(item) && !readOnly && builder.canEdit;
          const busy = builder.itemBusy(item.id);
          return (
            <View
              key={item.id}
              style={{
                backgroundColor: colors.surface,
                borderRadius: radii.md,
                borderWidth: 1,
                borderColor: colors.border,
                padding: space.md,
                gap: 6,
                opacity: busy ? 0.6 : 1,
              }}
            >
              <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: colors.text, fontWeight: '700', fontSize: 15 }}>
                    {editable ? '' : `${item.quantity} × `}
                    {item.nameSnapshot}
                  </Text>
                  {item.modifiers?.length ? (
                    <Text style={{ color: colors.textMuted, fontSize: 13 }}>
                      {item.modifiers.map((m) => m.nameSnapshot).join(', ')}
                    </Text>
                  ) : null}
                  {item.note ? <Text style={{ color: colors.warn, fontSize: 13 }}>“{item.note}”</Text> : null}
                </View>
                <View style={{ alignItems: 'flex-end', gap: 4 }}>
                  <Text style={{ color: colors.text, fontWeight: '700' }}>{format(item.lineTotalAmount)}</Text>
                  <Badge label={ti(item.status)} color={ITEM_STATUS_COLOR[item.status] ?? colors.textMuted} />
                </View>
              </Row>
              {editable ? (
                <Row style={{ justifyContent: 'space-between' }}>
                  <QtyStepper
                    value={item.quantity}
                    disabled={busy}
                    onChange={(q) => void builder.edit(item.id, { quantity: q })}
                  />
                  <Pressable onPress={() => void builder.remove(item.id)} disabled={busy} hitSlop={8}>
                    <Row style={{ gap: 4 }}>
                      <Ionicons name="trash-outline" size={18} color={colors.danger} />
                      <Text style={{ color: colors.danger, fontWeight: '600' }}>{t('remove')}</Text>
                    </Row>
                  </Pressable>
                </Row>
              ) : canCancel && !readOnly && item.status !== 'CANCELLED' && item.status !== 'NEW' ? (
                <Pressable onPress={() => onCancelItem(item)} hitSlop={8} style={{ alignSelf: 'flex-start' }}>
                  <Text style={{ color: colors.danger, fontSize: 13, fontWeight: '600' }}>{ta('cancelItem')}</Text>
                </Pressable>
              ) : null}
            </View>
          );
        })}
        {!readOnly && builder.canEdit ? (
          <View style={{ gap: 6 }}>
            <Field
              placeholder={t('orderNotePlaceholder')}
              value={note}
              onChangeText={setNote}
              onFocus={() => setEditingNote(true)}
              onBlur={() => {
                setEditingNote(false);
                if ((order.note ?? '') !== note) void builder.setNote(note);
              }}
            />
          </View>
        ) : order.note ? (
          <P>“{order.note}”</P>
        ) : null}
      </ScrollView>
      <Divider />
      <View style={{ paddingTop: space.sm, gap: 4 }}>
        <Line label={t('subtotal')} value={format(order.totals.subtotalAmount)} />
        {order.totals.discountAmount > 0 ? (
          <Line label={t('discount')} value={`−${format(order.totals.discountAmount)}`} color={colors.success} />
        ) : null}
        {order.totals.serviceFeeAmount > 0 ? <Line label={t('serviceFee')} value={format(order.totals.serviceFeeAmount)} /> : null}
        <Line label={t('total')} value={format(order.totals.totalAmount)} bold />
      </View>
      {!readOnly ? (
        <Row style={{ marginTop: space.sm }}>
          <Button
            style={{ flex: 1 }}
            title={builder.sending ? t('sending') : t('sendToKitchen')}
            loading={builder.sending}
            disabled={!hasUnsentItems(order)}
            onPress={() => void builder.sendToKitchen()}
          />
          <Button
            style={{ flex: 1 }}
            variant="secondary"
            title={ta('checkout')}
            disabled={items.length === 0}
            onPress={() => {
              if (hasUnsentItems(order)) {
                Alert.alert(ta('checkout'), t('sendToKitchen') + '?', [
                  { text: ta('checkout'), onPress: onCheckout },
                  { text: t('sendToKitchen'), onPress: () => void builder.sendToKitchen() },
                ]);
              } else onCheckout();
            }}
          />
        </Row>
      ) : null}
    </View>
  );
}

function Line({ label, value, bold, color }: { label: string; value: string; bold?: boolean; color?: string }) {
  return (
    <Row style={{ justifyContent: 'space-between' }}>
      <Text style={{ color: bold ? colors.text : colors.textMuted, fontWeight: bold ? '800' : '500', fontSize: bold ? 18 : 14 }}>
        {label}
      </Text>
      <Text style={{ color: color ?? colors.text, fontWeight: bold ? '800' : '600', fontSize: bold ? 18 : 14 }}>{value}</Text>
    </Row>
  );
}
