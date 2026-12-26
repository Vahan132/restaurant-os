import { Pressable, StyleSheet, Text, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { colors, radii, space } from '@/theme';

export const PIN_LENGTH = 6;

/** PIN dots + on-screen keypad used by staff login and manager step-up. */
export function PinDots({ length }: { length: number }) {
  return (
    <View style={styles.dots} accessibilityElementsHidden>
      {Array.from({ length: PIN_LENGTH }).map((_, i) => (
        <View key={i} style={[styles.dot, i < length && styles.dotFilled]} />
      ))}
    </View>
  );
}

export function PinPad({
  onDigit,
  onBackspace,
  disabled,
  backspaceLabel = 'Delete',
}: {
  onDigit: (d: string) => void;
  onBackspace: () => void;
  disabled?: boolean;
  backspaceLabel?: string;
}) {
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', '⌫'];
  return (
    <View style={styles.grid}>
      {keys.map((k, i) =>
        k === '' ? (
          <View key={i} style={styles.key} />
        ) : (
          <Pressable
            key={i}
            disabled={disabled}
            accessibilityLabel={k === '⌫' ? backspaceLabel : k}
            onPress={() => {
              Haptics.selectionAsync().catch(() => undefined);
              if (k === '⌫') onBackspace();
              else onDigit(k);
            }}
            style={({ pressed }) => [
              styles.key,
              styles.keyBg,
              pressed && { backgroundColor: colors.border },
              disabled && { opacity: 0.4 },
            ]}
          >
            <Text style={styles.keyText}>{k}</Text>
          </Pressable>
        ),
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  dots: { flexDirection: 'row', justifyContent: 'center', gap: space.md, marginVertical: space.lg },
  dot: { width: 16, height: 16, borderRadius: 8, borderWidth: 2, borderColor: colors.border },
  dotFilled: { backgroundColor: colors.accent, borderColor: colors.accent },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: space.sm },
  key: { width: '31.5%', height: 64, alignItems: 'center', justifyContent: 'center', borderRadius: radii.lg },
  keyBg: { backgroundColor: colors.surfaceAlt },
  keyText: { color: colors.text, fontSize: 26, fontWeight: '700' },
});
