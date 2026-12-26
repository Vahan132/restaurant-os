import { Share, Text, View } from 'react-native';
import { useTranslations, useLocale } from '@/i18n';
import {
  useOrdersControllerFiscalReceipt,
  useOrdersControllerReceipt,
} from '@/api/generated/orders/orders';
import { useMoney } from '@/lib/useMoney';
import { Button, Divider, Loading, P, Row, Sheet } from '@/components/ui';
import { colors } from '@/theme';

function fmtDate(iso: string | null | undefined, locale: string): string {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleString(locale);
  } catch {
    return iso;
  }
}

/** GET /orders/:id/receipt rendered in a sheet, shareable as text. */
export function ReceiptSheet({ orderId, visible, onDone }: { orderId: string; visible: boolean; onDone: () => void }) {
  const t = useTranslations('receipt');
  const tm = useTranslations('pay.method');
  const locale = useLocale();
  const { format } = useMoney();
  const { data: r, isLoading } = useOrdersControllerReceipt(orderId, { query: { enabled: visible } });

  function share() {
    if (!r) return;
    const lines = [
      r.restaurantName,
      r.address ?? '',
      `${t('orderNumber')} #${r.orderNumber}${r.tableName ? ` · ${t('table')} ${r.tableName}` : ''}`,
      fmtDate(r.closedAt ?? r.createdAt, locale),
      '',
      ...r.items.map((i) => `${i.qty} × ${i.name}  ${format(i.lineTotal)}`),
      '',
      `${t('total')}: ${format(r.totalAmount)}`,
      r.footer ?? '',
    ];
    void Share.share({ message: lines.filter((l) => l !== undefined).join('\n') });
  }

  return (
    <Sheet
      visible={visible}
      onClose={onDone}
      footer={
        <Row>
          <Button style={{ flex: 1 }} variant="secondary" title={t('print')} onPress={share} disabled={!r} />
          <Button style={{ flex: 1 }} title={t('done')} onPress={onDone} />
        </Row>
      }
    >
      {isLoading || !r ? (
        <Loading />
      ) : (
        <View style={{ gap: 6 }}>
          <Text style={{ color: colors.text, fontWeight: '800', fontSize: 18, textAlign: 'center' }}>{r.restaurantName}</Text>
          {r.address ? <P style={{ textAlign: 'center' }}>{r.address}</P> : null}
          {r.phone ? <P style={{ textAlign: 'center' }}>{r.phone}</P> : null}
          <Divider />
          <KV k={t('orderNumber')} v={`#${r.orderNumber}`} />
          {r.tableName ? <KV k={t('table')} v={r.tableName} /> : null}
          {r.servedByName ? <KV k={t('servedBy')} v={r.servedByName} /> : null}
          <KV k={t('date')} v={fmtDate(r.closedAt ?? r.createdAt, locale)} />
          <Divider />
          {r.items.map((i, idx) => (
            <View key={idx}>
              <KV k={`${i.qty} × ${i.name}`} v={format(i.lineTotal)} />
              {i.modifiers?.length ? (
                <P style={{ fontSize: 13 }}>{i.modifiers.map((m) => m.name).join(', ')}</P>
              ) : null}
            </View>
          ))}
          <Divider />
          <KV k={t('subtotal')} v={format(r.subtotalAmount)} />
          {r.discountAmount > 0 ? <KV k={t('discount')} v={`− ${format(r.discountAmount)}`} /> : null}
          {r.serviceFeeAmount > 0 ? <KV k={t('serviceFee')} v={format(r.serviceFeeAmount)} /> : null}
          <KV k={t('total')} v={format(r.totalAmount)} bold />
          {r.payments.map((p, idx) => (
            <KV key={idx} k={tm(p.method)} v={format(p.amount)} />
          ))}
          {r.footer ? <P style={{ textAlign: 'center', marginTop: 8 }}>{r.footer}</P> : null}
        </View>
      )}
    </Sheet>
  );
}

export function FiscalReceiptSheet({ orderId, visible, onDone }: { orderId: string; visible: boolean; onDone: () => void }) {
  const t = useTranslations('fiscal');
  const locale = useLocale();
  const { format } = useMoney();
  const { data, isLoading, isError } = useOrdersControllerFiscalReceipt(orderId, { query: { enabled: visible } });
  return (
    <Sheet visible={visible} onClose={onDone} title={t('receiptTitle')} footer={<Button title={t('done')} onPress={onDone} />}>
      {isLoading ? (
        <Loading />
      ) : isError || !data ? (
        <P style={{ color: colors.danger }}>{t('loadError')}</P>
      ) : (
        <View style={{ gap: 6 }}>
          <KV k={t('fiscalNumber')} v={data.fiscalNumber} />
          <KV k={t('receiptId')} v={data.receiptId} />
          <KV k={t('issuedAt')} v={fmtDate(data.fiscalizedAt, locale)} />
          <KV k="Σ" v={format(data.totalAmount)} bold />
          {data.qr ? <P style={{ fontSize: 12 }}>{t('qrHint')}: {data.qr}</P> : null}
        </View>
      )}
    </Sheet>
  );
}

function KV({ k, v, bold }: { k: string; v: string; bold?: boolean }) {
  return (
    <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
      <Text style={{ color: bold ? colors.text : colors.textMuted, fontWeight: bold ? '800' : '500', flex: 1 }}>{k}</Text>
      <Text style={{ color: colors.text, fontWeight: bold ? '800' : '600' }}>{v}</Text>
    </Row>
  );
}
