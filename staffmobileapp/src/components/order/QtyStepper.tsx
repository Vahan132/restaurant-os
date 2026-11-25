import { Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, radii } from '@/theme';

export function QtyStepper({
  value,
  onChange,
  min = 1,
  disabled,
}: {
  value: number;
  onChange: (v: number) => void;
  min?: number;
  disabled?: boolean;
}) {
  const btn = {
    width: 40,
    height: 40,
    borderRadius: radii.md,
    backgroundColor: colors.surfaceAlt,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  };
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, opacity: disabled ? 0.5 : 1 }}>
      <Pressable disabled={disabled || value <= min} onPress={() => onChange(value - 1)} style={btn}>
        <Ionicons name="remove" size={20} color={colors.text} />
      </Pressable>
      <Text style={{ color: colors.text, fontSize: 18, fontWeight: '800', minWidth: 24, textAlign: 'center' }}>{value}</Text>
      <Pressable disabled={disabled} onPress={() => onChange(value + 1)} style={btn}>
        <Ionicons name="add" size={20} color={colors.text} />
      </Pressable>
    </View>
  );
}
