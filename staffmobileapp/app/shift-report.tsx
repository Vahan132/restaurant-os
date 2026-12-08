import { RefreshControl, ScrollView, Text, View } from 'react-native';
import { Stack } from 'expo-router';
import { useTranslations, useLocale } from '@/i18n';
import { useShiftReport } from '@/lib/useShiftReport';
import { useMoney } from '@/lib/useMoney';
import { Card, ErrorState, Loading, P, Row, Screen } from '@/components/ui';
import { colors, space } from '@/theme';

/** Cashier shift report: today's take per payment method at this branch. */
export default function ShiftReportScreen() {
  const t = useTranslations('shiftReport');
  const tm = useTranslations('pay.method');
  const locale = useLocale();
  const { format } = useMoney();
  const q = useShiftReport();
  return (
    <Screen padded={false} edges={['bottom']}>
      <Stack.Screen options={{ title: t('title') }} />
      {q.isLoading ? (
        <Loading />
      ) : q.isError || !q.data ? (
        <ErrorState message={t('loadError')} onRetry={() => q.refetch()} retryLabel={t('refresh')} />
      ) : (
        <ScrollView
          contentContainerStyle={{ padding: space.lg, gap: space.md }}
          refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => q.refetch()} tintColor={colors.accent} />}
        >
          <P>{t('forDay', { date: new Date(`${q.data.date}T12:00:00`).toLocaleDateString(locale) })}</P>
          <Card>
            <P>{t('total')}</P>
            <Text style={{ color: colors.text, fontSize: 32, fontWeight: '800' }}>{format(q.data.totalAmount)}</Text>
            <P>
              {t('paymentCount', { count: q.data.paymentCount })} · {t('orderCount', { count: q.data.orderCount })}
            </P>
          </Card>
          {q.data.rows.length === 0 ? <P>{t('empty')}</P> : null}
          {q.data.rows.map((r) => (
            <Card key={r.method}>
              <Row style={{ justifyContent: 'space-between' }}>
                <Text style={{ color: colors.text, fontSize: 17, fontWeight: '700' }}>{tm(r.method)}</Text>
                <Text style={{ color: colors.text, fontSize: 17, fontWeight: '800' }}>{format(r.amount)}</Text>
              </Row>
              <P>{t('paymentCount', { count: r.paymentCount })}</P>
            </Card>
          ))}
          <View style={{ height: space.lg }} />
          <P style={{ fontSize: 12 }}>{t('basisNote')}</P>
        </ScrollView>
      )}
    </Screen>
  );
}
