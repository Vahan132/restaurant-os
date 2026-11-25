import { useState } from 'react';
import { FlatList, RefreshControl, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useTranslations } from '@/i18n';
import { useActiveOrders } from '@/lib/useActiveOrders';
import { useMoney } from '@/lib/useMoney';
import { useTableNames } from '@/lib/tableNames';
import { Badge, Card, Chip, ErrorState, H1, Loading, P, Row, Screen } from '@/components/ui';
import { colors, space } from '@/theme';

/** Open orders (mine / all) — quick jump back into any running bill. */
export default function OrdersScreen() {
  const t = useTranslations('staff.orders');
  const th = useTranslations('home');
  const to = useTranslations('orderStatus');
  const tp = useTranslations('pay.status');
  const tc = useTranslations('common');
  const router = useRouter();
  const [mine, setMine] = useState(true);
  const q = useActiveOrders({ mine });
  const names = useTableNames();
  const { format } = useMoney();

  return (
    <Screen padded={false}>
      <View style={{ padding: space.lg, gap: space.sm }}>
        <H1>{t('title')}</H1>
        <Row>
          <Chip label={t('mine')} active={mine} onPress={() => setMine(true)} />
          <Chip label={t('all')} active={!mine} onPress={() => setMine(false)} />
        </Row>
      </View>
      {q.isLoading ? (
        <Loading />
      ) : q.isError ? (
        <ErrorState message={t('empty')} onRetry={() => q.refetch()} retryLabel={tc('retry')} />
      ) : (
        <FlatList
          data={[...q.orders].sort((a, b) => b.orderNumber - a.orderNumber)}
          keyExtractor={(o) => o.id}
          contentContainerStyle={{ padding: space.lg, paddingTop: 0, gap: space.sm }}
          refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => q.refetch()} tintColor={colors.accent} />}
          ListEmptyComponent={<P>{t('empty')}</P>}
          renderItem={({ item: o }) => (
            <Card onPress={() => router.push(`/orders/${o.id}`)}>
              <Row style={{ justifyContent: 'space-between' }}>
                <Text style={{ color: colors.text, fontSize: 17, fontWeight: '800' }}>
                  {o.type === 'TAKEAWAY' ? t('takeaway') : t('table', { name: (o.tableId && names.get(o.tableId)) || '—' })}
                </Text>
                <Text style={{ color: colors.text, fontSize: 17, fontWeight: '800' }}>{format(o.totals.totalAmount)}</Text>
              </Row>
              <Row style={{ justifyContent: 'space-between' }}>
                <P>
                  {th('orderNo', { number: o.orderNumber })} · {th('items', { count: o.items?.length ?? 0 })}
                </P>
                <Row>
                  <Badge label={to(o.status)} color={o.status === 'READY' ? colors.success : colors.info} />
                  <Badge label={tp(o.paymentStatus)} color={o.paymentStatus === 'PAID' ? colors.success : colors.warn} />
                </Row>
              </Row>
            </Card>
          )}
        />
      )}
    </Screen>
  );
}
