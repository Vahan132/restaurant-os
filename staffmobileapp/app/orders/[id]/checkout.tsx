import { useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useTranslations } from '@/i18n';
import { useOrdersControllerGet } from '@/api/generated/orders/orders';
import type { OrderResponse, RecordPaymentDtoMethod } from '@/api/generated/model';
import { useMoney } from '@/lib/useMoney';
import { useCheckout } from '@/lib/useCheckout';
import { useFiscal } from '@/lib/useFiscal';
import { fiscalHintKey, isDeviceSyncCode } from '@/lib/fiscal';
import { activePayments, canTransact, isOrderCancelled, isOrderClosed, isPaid, remainingBalance } from '@/lib/payments';
import { visibleItems } from '@/lib/orders';
import { PERMISSIONS, useEffectivePermissions } from '@/lib/permissions';
import { Badge, Button, Card, Chip, ErrorState, Field, H2, Loading, P, Row, Screen, Sheet } from '@/components/ui';
import { FiscalReceiptSheet, ReceiptSheet } from '@/components/checkout/Receipts';
import { colors, radii, space } from '@/theme';
import { RoomTimerForTable } from '@/components/rooms/RoomTimerBar';

const METHODS: RecordPaymentDtoMethod[] = ['CASH', 'CARD', 'BANK_TRANSFER', 'OTHER'];

/** Checkout: bill, payments (with cash change), splits, fiscalization, close, receipt. */
export default function CheckoutScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const t = useTranslations('pay');
  const tc = useTranslations('common');
  const { format, fromMinor, toMinor } = useMoney();
  const permissions = useEffectivePermissions();
  const { data: order, isLoading, isError, refetch } = useOrdersControllerGet(id, { query: { enabled: Boolean(id) } });
  const checkout = useCheckout(id);

  const [amountStr, setAmountStr] = useState('');
  const [method, setMethod] = useState<RecordPaymentDtoMethod>('CASH');
  const [tendered, setTendered] = useState('');
  const [parts, setParts] = useState(2);
  const [splitOpen, setSplitOpen] = useState(false);
  const [showReceipt, setShowReceipt] = useState(false);

  const remaining = order ? remainingBalance(order) : 0;
  useEffect(() => {
    setAmountStr(remaining > 0 ? String(fromMinor(remaining)) : '');
    setTendered('');
  }, [remaining, fromMinor]);
  useEffect(() => {
    if (checkout.justClosed) setShowReceipt(true);
  }, [checkout.justClosed]);

  if (isLoading) return <Screen edges={['bottom']}><Loading /></Screen>;
  if (isError || !order) {
    return (
      <Screen edges={['bottom']}>
        <ErrorState message={t('loadError')} onRetry={() => refetch()} retryLabel={tc('retry')} />
      </Screen>
    );
  }

  const closed = isOrderClosed(order);
  const cancelled = isOrderCancelled(order);
  const paid = isPaid(order);
  const transactable = canTransact(order);

  const amountMinor = toMinor(Number(amountStr.replace(',', '.')) || 0);
  const tenderedMinor = toMinor(Number(tendered.replace(',', '.')) || 0);
  const isCash = method === 'CASH';
  const amountValid = amountMinor >= 1 && amountMinor <= remaining;
  const tenderedValid = !isCash || tendered === '' || tenderedMinor >= amountMinor;
  const change = isCash && tenderedMinor > amountMinor ? tenderedMinor - amountMinor : 0;

  async function record() {
    const res = await checkout.addPayment({
      method,
      amount: amountMinor,
      ...(isCash && tenderedMinor > 0 ? { tenderedAmount: tenderedMinor } : {}),
    });
    if (res !== null) setTendered('');
  }

  const goHome = () => router.replace('/tables');

  return (
    <Screen scroll edges={['bottom']}>
      <Stack.Screen
        options={{
          title: `${t('title')} · #${order.orderNumber}`,
          headerRight: () =>
            closed ? (
              <Pressable onPress={() => setShowReceipt(true)} hitSlop={10}>
                <Ionicons name="receipt-outline" size={24} color={colors.text} />
              </Pressable>
            ) : null,
        }}
      />
      {/* ROOMS-1: stop the room clock before closing (the API refuses otherwise). */}
      {!cancelled && !closed ? <RoomTimerForTable tableId={order.tableId} flush /> : null}
      {cancelled || closed ? (
        <Card>
          <P muted={false}>{cancelled ? t('orderCancelledNotice') : t('orderClosedNotice')}</P>
          {closed ? <FiscalBlock order={order} /> : null}
          <Row>
            {closed ? <Button style={{ flex: 1 }} variant="secondary" title={t('viewReceipt')} onPress={() => setShowReceipt(true)} /> : null}
            <Button style={{ flex: 1 }} title={t('backHome')} onPress={goHome} />
          </Row>
        </Card>
      ) : (
        <>
          <BillCard order={order} canVoid={checkout.canVoid} voiding={checkout.voiding} onVoid={checkout.voidPayment} />

          {checkout.canPay ? (
            <Card>
              <H2>{t('recordPayment')}</H2>
              <Row style={{ flexWrap: 'wrap' }}>
                {METHODS.map((m) => (
                  <Chip key={m} label={t(`method.${m}`)} active={method === m} onPress={() => setMethod(m)} />
                ))}
              </Row>
              <Field
                label={t('amount')}
                value={amountStr}
                onChangeText={setAmountStr}
                keyboardType="decimal-pad"
                error={amountStr && !amountValid ? `≤ ${format(remaining)}` : null}
              />
              <Pressable onPress={() => setAmountStr(String(fromMinor(remaining)))}>
                <Text style={{ color: colors.accent, fontWeight: '600' }}>{t('useRemaining', { amount: format(remaining) })}</Text>
              </Pressable>
              {isCash ? (
                <>
                  <Field label={t('tendered')} value={tendered} onChangeText={setTendered} keyboardType="decimal-pad" />
                  {change > 0 ? (
                    <Row style={{ justifyContent: 'space-between' }}>
                      <P>{t('change')}</P>
                      <Text style={{ color: colors.success, fontSize: 20, fontWeight: '800' }}>{format(change)}</Text>
                    </Row>
                  ) : null}
                </>
              ) : null}
              <Button
                title={t('recordPayment')}
                loading={checkout.paying}
                disabled={!amountValid || !tenderedValid || remaining <= 0}
                onPress={record}
              />
            </Card>
          ) : (
            <Card>
              <P>{t('noPermissionPay')}</P>
            </Card>
          )}

          {checkout.canPay ? (
            <Card>
              <H2>{t('splitEven')}</H2>
              <Row>
                <P>{t('splitParts')}</P>
                <View style={{ flex: 1 }} />
                <Button small variant="secondary" title="−" onPress={() => setParts((p) => Math.max(2, p - 1))} />
                <Text style={{ color: colors.text, fontSize: 18, fontWeight: '800', minWidth: 28, textAlign: 'center' }}>{parts}</Text>
                <Button small variant="secondary" title="+" onPress={() => setParts((p) => Math.min(50, p + 1))} />
              </Row>
              <Row>
                <Button style={{ flex: 1 }} small title={t('splitEven')} loading={checkout.splitting} onPress={() => checkout.splitEven(parts)} />
                {checkout.splitResult ? <Button small variant="ghost" title={t('clear')} onPress={checkout.clearSplit} /> : null}
              </Row>
              {checkout.splitResult ? (
                <>
                  <P>{t('splitHint')}</P>
                  <Row style={{ flexWrap: 'wrap' }}>
                    {checkout.splitResult.shares.map((s, i) => (
                      <Chip key={i} label={`${i + 1}: ${format(s)}`} onPress={() => setAmountStr(String(fromMinor(s)))} />
                    ))}
                  </Row>
                </>
              ) : null}
            </Card>
          ) : null}

          {permissions.includes(PERMISSIONS.ORDER_EDIT) ? (
            <Button variant="secondary" title={t('splitItems')} disabled={!transactable} onPress={() => setSplitOpen(true)} />
          ) : null}

          <FiscalBlock order={order} />

          <Button
            variant="success"
            title={checkout.closing ? t('closing') : t('closeBill')}
            loading={checkout.closing}
            disabled={!paid || !checkout.canPay}
            onPress={() => checkout.close()}
          />
          {!paid ? <P style={{ textAlign: 'center' }}>{t('remainingToClose', { amount: format(remaining) })}</P> : null}
        </>
      )}

      <SplitItemsSheet
        order={order}
        visible={splitOpen}
        splitting={checkout.splitting}
        onClose={() => setSplitOpen(false)}
        onMove={async (ids) => {
          const newCheck = await checkout.splitItems(ids);
          setSplitOpen(false);
          if (newCheck) {
            Alert.alert(t('splitDoneTitle'), `${t('newCheckCreated', { number: newCheck.orderNumber })}\n${t('bothChecksNote')}`, [
              { text: t('stayHere'), style: 'cancel' },
              { text: t('openNewCheck'), onPress: () => router.replace(`/orders/${newCheck.id}/checkout`) },
            ]);
          }
        }}
      />
      <ReceiptSheet
        orderId={order.id}
        visible={showReceipt}
        onDone={() => {
          setShowReceipt(false);
          if (closed) goHome();
        }}
      />
    </Screen>
  );
}

function BillCard({
  order,
  canVoid,
  voiding,
  onVoid,
}: {
  order: OrderResponse;
  canVoid: boolean;
  voiding: boolean;
  onVoid: (paymentId: string) => void;
}) {
  const t = useTranslations('pay');
  const tb = useTranslations('builder');
  const tc = useTranslations('common');
  const { format } = useMoney();
  const payments = activePayments(order);
  const remaining = remainingBalance(order);
  return (
    <Card>
      {visibleItems(order).map((i) => (
        <Row key={i.id} style={{ justifyContent: 'space-between' }}>
          <Text style={{ color: colors.text, flex: 1 }}>
            {i.quantity} × {i.nameSnapshot}
          </Text>
          <Text style={{ color: colors.text }}>{format(i.lineTotalAmount)}</Text>
        </Row>
      ))}
      <View style={{ height: 1, backgroundColor: colors.border, marginVertical: 4 }} />
      {order.totals.discountAmount > 0 ? (
        <Row style={{ justifyContent: 'space-between' }}>
          <P>{tb('discount')}</P>
          <Text style={{ color: colors.success }}>−{format(order.totals.discountAmount)}</Text>
        </Row>
      ) : null}
      {order.totals.serviceFeeAmount > 0 ? (
        <Row style={{ justifyContent: 'space-between' }}>
          <P>{tb('serviceFee')}</P>
          <Text style={{ color: colors.text }}>{format(order.totals.serviceFeeAmount)}</Text>
        </Row>
      ) : null}
      <Row style={{ justifyContent: 'space-between' }}>
        <Text style={{ color: colors.text, fontSize: 20, fontWeight: '800' }}>{tb('total')}</Text>
        <Text style={{ color: colors.text, fontSize: 20, fontWeight: '800' }}>{format(order.totals.totalAmount)}</Text>
      </Row>
      <Row style={{ justifyContent: 'space-between' }}>
        <P>{t('paid')}</P>
        <Text style={{ color: colors.success, fontWeight: '700' }}>{format(order.paidAmount)}</Text>
      </Row>
      <Row style={{ justifyContent: 'space-between' }}>
        <P>{t('remaining')}</P>
        <Text style={{ color: remaining > 0 ? colors.warn : colors.success, fontWeight: '800', fontSize: 18 }}>
          {format(remaining)}
        </Text>
      </Row>
      <Badge label={t(`status.${order.paymentStatus}`)} color={order.paymentStatus === 'PAID' ? colors.success : colors.warn} />
      {payments.length > 0 ? (
        <View style={{ gap: 6, marginTop: 6 }}>
          <Text style={{ color: colors.textMuted, fontWeight: '700' }}>{t('payments')}</Text>
          {payments.map((p) => (
            <Row key={p.id} style={{ justifyContent: 'space-between' }}>
              <Text style={{ color: colors.text }}>
                {t(`method.${p.method}`)} · {format(p.amount)}
              </Text>
              {canVoid ? (
                <Pressable
                  disabled={voiding}
                  onPress={() =>
                    Alert.alert(t('void'), `${t(`method.${p.method}`)} · ${format(p.amount)}`, [
                      { text: tc('cancel'), style: 'cancel' },
                      { text: t('void'), style: 'destructive', onPress: () => onVoid(p.id) },
                    ])
                  }
                >
                  <Text style={{ color: colors.danger, fontWeight: '600' }}>{t('void')}</Text>
                </Pressable>
              ) : null}
            </Row>
          ))}
        </View>
      ) : null}
    </Card>
  );
}

function FiscalBlock({ order }: { order: OrderResponse }) {
  const t = useTranslations('fiscal');
  const { fiscalize, fiscalizing, canFiscalize } = useFiscal(order.id);
  const [show, setShow] = useState(false);
  const status = order.fiscalStatus ?? null;
  if (status == null || !canFiscalize) return null;
  const hint = fiscalHintKey(order.fiscalError);
  return (
    <Card>
      <Row style={{ justifyContent: 'space-between' }}>
        <H2>{t('title')}</H2>
        <Badge
          label={status}
          color={status === 'OK' ? colors.success : status === 'FAILED' ? colors.danger : colors.warn}
        />
      </Row>
      {status === 'FAILED' ? (
        <P style={{ color: isDeviceSyncCode(order.fiscalError) ? colors.warn : colors.danger }}>
          {isDeviceSyncCode(order.fiscalError)
            ? t('deviceSyncBody')
            : hint
              ? t(hint)
              : t('fatalBody', { code: order.fiscalError ?? '—' })}
        </P>
      ) : null}
      {status === 'PENDING' || status === 'FAILED' ? (
        <Button
          title={fiscalizing ? t('fiscalizing') : status === 'PENDING' ? t('fiscalize') : t('retry')}
          loading={fiscalizing}
          onPress={() => fiscalize()}
        />
      ) : (
        <Button variant="secondary" title={t('reprint')} onPress={() => setShow(true)} />
      )}
      <FiscalReceiptSheet orderId={order.id} visible={show} onDone={() => setShow(false)} />
    </Card>
  );
}

function SplitItemsSheet({
  order,
  visible,
  splitting,
  onMove,
  onClose,
}: {
  order: OrderResponse;
  visible: boolean;
  splitting: boolean;
  onMove: (ids: string[]) => void;
  onClose: () => void;
}) {
  const t = useTranslations('pay');
  const { format } = useMoney();
  const [selected, setSelected] = useState<string[]>([]);
  useEffect(() => {
    if (visible) setSelected([]);
  }, [visible]);
  const items = useMemo(() => visibleItems(order), [order]);
  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title={t('splitItems')}
      footer={
        <Button
          title={t('moveToNewCheck')}
          loading={splitting}
          disabled={selected.length === 0 || selected.length === items.length}
          onPress={() => onMove(selected)}
        />
      }
    >
      <P>{t('splitItemsHint')}</P>
      {items.map((i) => {
        const on = selected.includes(i.id);
        return (
          <Pressable
            key={i.id}
            onPress={() => setSelected((s) => (on ? s.filter((x) => x !== i.id) : [...s, i.id]))}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: space.md,
              padding: space.md,
              borderRadius: radii.md,
              borderWidth: 1,
              borderColor: on ? colors.accent : colors.border,
              backgroundColor: on ? colors.accentMuted : colors.surfaceAlt,
            }}
          >
            <Ionicons name={on ? 'checkbox' : 'square-outline'} size={22} color={on ? colors.accent : colors.textMuted} />
            <Text style={{ color: colors.text, flex: 1 }}>
              {i.quantity} × {i.nameSnapshot}
            </Text>
            <Text style={{ color: colors.text }}>{format(i.lineTotalAmount)}</Text>
          </Pressable>
        );
      })}
    </Sheet>
  );
}

