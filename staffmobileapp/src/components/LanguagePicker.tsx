import { View } from 'react-native';
import { LOCALES, useLocaleStore } from '@/i18n';
import { Chip } from './ui';

/** hy / en / ru switcher. `compact` shows short codes. */
export function LanguagePicker({ compact }: { compact?: boolean }) {
  const locale = useLocaleStore((s) => s.locale);
  const setLocale = useLocaleStore((s) => s.setLocale);
  return (
    <View style={{ flexDirection: 'row', gap: 6 }}>
      {LOCALES.map((l) => (
        <Chip
          key={l.code}
          label={compact ? l.code.toUpperCase() : l.label}
          active={l.code === locale}
          onPress={() => setLocale(l.code)}
        />
      ))}
    </View>
  );
}
