import { Text, View } from 'react-native';
import { useTranslations } from '@/i18n';
import { useRealtime } from '@/lib/realtime/RealtimeProvider';
import { colors } from '@/theme';

/** Small live/offline indicator for the realtime connection. */
export function ConnectionDot({ showLabel }: { showLabel?: boolean }) {
  const t = useTranslations('staff.more');
  const { connected } = useRealtime();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      <View
        style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: connected ? colors.success : colors.warn }}
      />
      {showLabel ? (
        <Text style={{ color: colors.textMuted, fontSize: 13 }}>{connected ? t('connected') : t('disconnected')}</Text>
      ) : null}
    </View>
  );
}
