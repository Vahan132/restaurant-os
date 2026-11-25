import { useState } from 'react';
import { Alert, FlatList, RefreshControl, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useTranslations, useLocale } from '@/i18n';
import { usePendingOrderRequests } from '@/lib/useOrderRequests';
import { useOrderRequestActions } from '@/lib/useOrderRequestActions';
import { useMoney } from '@/lib/useMoney';
import { Button, Card, H1, Loading, P, Row, Screen } from '@/components/ui';
import { ReasonSheet } from '@/components/order/Sheets';
import { colors, space } from '@/theme';

/** Customer QR order requests: confirm (fires to kitchen) or reject. */
export default function RequestsScreen() {
  const t = useTranslations('requests');
  const ts = useTranslations('staff.requests');
  const router = useRouter();
  const locale = useLocale();
  const { format } = useMoney();
  const q = usePendingOrderRequests();
  const actions = useOrderRequestActions();
  const [rejecting, setRejecting] = useState<string | null>(null);

  if (!q.canList) {
    return (
      <Screen>
        <H1>{ts('title')}</H1>
        <P>{ts('noPermission')}</P>
      </Screen>
    );
  }

  return (
    <Screen padded={false}>
      <View style={{ padding: space.lg }}>
        <H1>{t('title')}</H1>
      </View>
      {q.isLoading ? (
        <Loading />
      ) : (
        <FlatList
          data={q.requests}
          keyExtractor={(r) => r.id}
          contentContainerStyle={{ padding: space.lg, paddingTop: 0, gap: space.sm }}
          refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => q.refetch()} tintColor={colors.accent} />}
          ListEmptyComponent={<P>{t('empty')}</P>}
          renderItem={({ item: r }) => {
            const total = r.items.reduce((s, i) => s + i.lineTotalAmount, 0);
            const busy = actions.busyId === r.id;
            return (
              <Card>
                <Row style={{ justifyContent: 'space-between' }}>
                  <Text style={{ color: colors.text, fontSize: 17, fontWeight: '800' }}>
                    {t('tableFallback')} {r.tableName ?? ''}
                  </Text>
                  <P>{new Date(r.createdAt).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })}</P>
                </Row>
                {r.customerName ? <P>{r.customerName}</P> : null}
                {r.items.map((i, idx) => (
                  <View key={idx}>
                    <Row style={{ justifyContent: 'space-between' }}>
                      <Text style={{ color: colors.text, flex: 1 }}>
                        {i.quantity} × {i.name}
                      </Text>
                      <Text style={{ color: colors.text }}>{format(i.lineTotalAmount)}</Text>
                    </Row>
                    {i.modifiers.length ? <P style={{ fontSize: 13 }}>{i.modifiers.map((m) => m.name).join(', ')}</P> : null}
                  </View>
                ))}
                {r.note ? <Text style={{ color: colors.warn }}>“{r.note}”</Text> : null}
                <Row style={{ justifyContent: 'space-between' }}>
                  <P>{t('total')}</P>
                  <Text style={{ color: colors.text, fontWeight: '800', fontSize: 17 }}>{format(total)}</Text>
                </Row>
                <Row>
                  {actions.canReject ? (
                    <Button style={{ flex: 1 }} variant="ghost" title={t('reject')} disabled={busy} onPress={() => setRejecting(r.id)} />
                  ) : null}
                  {actions.canConfirm ? (
                    <Button
                      style={{ flex: 1 }}
                      title={t('confirm')}
                      loading={busy}
                      onPress={async () => {
                        const order = await actions.confirm(r.id);
                        if (order) {
                          Alert.alert(t('confirmedTitle'), t('openOrderPrompt', { number: order.orderNumber }), [
                            { text: t('dismiss'), style: 'cancel' },
                            { text: t('openOrder'), onPress: () => router.push(`/orders/${order.id}`) },
                          ]);
                        }
                      }}
                    />
                  ) : null}
                </Row>
              </Card>
            );
          }}
        />
      )}
      <ReasonSheet
        visible={rejecting !== null}
        title={t('rejectTitle')}
        confirmLabel={t('reject')}
        onClose={() => setRejecting(null)}
        onSubmit={async (reason) => {
          const id = rejecting;
          setRejecting(null);
          if (id) await actions.reject(id, reason);
        }}
      />
    </Screen>
  );
}
