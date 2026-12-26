import { Stack } from 'expo-router';
import { useTranslations } from '@/i18n';
import { MoreScreen } from '@/components/MoreScreen';

/** Settings for the kitchen device (POS uses the More tab). */
export default function SettingsScreen() {
  const t = useTranslations('staff.kitchen');
  return (
    <>
      <Stack.Screen options={{ title: t('settings') }} />
      <MoreScreen />
    </>
  );
}
