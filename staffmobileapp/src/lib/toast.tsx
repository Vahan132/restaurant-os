import { useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { create } from 'zustand';
import { colors, radii, space } from '@/theme';

/** Global toast queue (API mirrors the POS web `toast` helper). */
type Kind = 'success' | 'error' | 'info' | 'warning';
interface ToastItem {
  id: number;
  kind: Kind;
  title: string;
  body?: string;
}
interface ToastState {
  items: ToastItem[];
  push: (kind: Kind, title: string, body?: string) => void;
  dismiss: (id: number) => void;
}

let nextId = 1;
const useToastStore = create<ToastState>((set) => ({
  items: [],
  push: (kind, title, body) =>
    set((s) => ({ items: [...s.items.slice(-2), { id: nextId++, kind, title, body }] })),
  dismiss: (id) => set((s) => ({ items: s.items.filter((i) => i.id !== id) })),
}));

function haptic(kind: Kind) {
  const type =
    kind === 'error'
      ? Haptics.NotificationFeedbackType.Error
      : kind === 'warning'
        ? Haptics.NotificationFeedbackType.Warning
        : Haptics.NotificationFeedbackType.Success;
  Haptics.notificationAsync(type).catch(() => undefined);
}

export const toast = {
  success: (title: string, body?: string) => {
    haptic('success');
    useToastStore.getState().push('success', title, body);
  },
  error: (title: string, body?: string) => {
    haptic('error');
    useToastStore.getState().push('error', title, body);
  },
  info: (title: string, body?: string) => useToastStore.getState().push('info', title, body),
  warning: (title: string, body?: string) => {
    haptic('warning');
    useToastStore.getState().push('warning', title, body);
  },
};

const KIND_COLOR: Record<Kind, string> = {
  success: colors.success,
  error: colors.danger,
  info: colors.info,
  warning: colors.warn,
};

function ToastRow({ item }: { item: ToastItem }) {
  const dismiss = useToastStore((s) => s.dismiss);
  useEffect(() => {
    const id = setTimeout(() => dismiss(item.id), item.kind === 'error' ? 5000 : 3000);
    return () => clearTimeout(id);
  }, [item, dismiss]);
  return (
    <Pressable onPress={() => dismiss(item.id)} style={[styles.toast, { borderLeftColor: KIND_COLOR[item.kind] }]}>
      <Text style={styles.title}>{item.title}</Text>
      {item.body ? <Text style={styles.body}>{item.body}</Text> : null}
    </Pressable>
  );
}

export function ToastHost() {
  const items = useToastStore((s) => s.items);
  const insets = useSafeAreaInsets();
  if (items.length === 0) return null;
  return (
    <View pointerEvents="box-none" style={[styles.host, { top: insets.top + space.sm }]}>
      {items.map((item) => (
        <ToastRow key={item.id} item={item} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  host: { position: 'absolute', left: space.md, right: space.md, gap: space.sm, zIndex: 1000 },
  toast: {
    backgroundColor: colors.surfaceAlt,
    borderRadius: radii.md,
    borderLeftWidth: 4,
    padding: space.md,
    shadowColor: '#000',
    shadowOpacity: 0.4,
    shadowRadius: 10,
    elevation: 8,
  },
  title: { color: colors.text, fontWeight: '700', fontSize: 15 },
  body: { color: colors.textMuted, fontSize: 14, marginTop: 2 },
});
