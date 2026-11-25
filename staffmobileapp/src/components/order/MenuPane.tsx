import { useMemo, useState } from 'react';
import { FlatList, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { Image } from 'react-native';
import { useLocale, useTranslations } from '@/i18n';
import type { MenuItemDetailResponse } from '@/api/generated/model';
import { useMenu } from '@/lib/useMenu';
import { useMoney } from '@/lib/useMoney';
import { localName } from '@/lib/localize';
import { Chip, ErrorState, Loading, P } from '@/components/ui';
import { colors, radii, space } from '@/theme';

/** Category chips + search + item grid. Tapping an item calls onPick. */
export function MenuPane({
  onPick,
  disabled,
  columns = 2,
}: {
  onPick: (item: MenuItemDetailResponse) => void;
  disabled?: boolean;
  columns?: number;
}) {
  const t = useTranslations('builder');
  const ts = useTranslations('staff.order');
  const tc = useTranslations('common');
  const locale = useLocale();
  const { format } = useMoney();
  const { data, isLoading, isError, refetch } = useMenu();
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [query, setQuery] = useState('');

  const categories = useMemo(() => data ?? [], [data]);
  const activeCat = categoryId ?? categories[0]?.id ?? null;

  const items = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (q) {
      return categories
        .flatMap((c) => c.items)
        .filter(
          (i) =>
            localName(i, locale).toLowerCase().includes(q) ||
            i.name.toLowerCase().includes(q) ||
            i.code?.toLowerCase().includes(q),
        );
    }
    return categories.find((c) => c.id === activeCat)?.items ?? [];
  }, [categories, activeCat, query, locale]);

  if (isLoading) return <Loading />;
  if (isError) return <ErrorState message={t('menuLoadError')} onRetry={() => refetch()} retryLabel={tc('retry')} />;

  return (
    <View style={{ flex: 1, gap: space.sm }}>
      <TextInput
        value={query}
        onChangeText={setQuery}
        placeholder={t('searchMenu')}
        placeholderTextColor={colors.textFaint}
        clearButtonMode="while-editing"
        style={{
          height: 44,
          borderRadius: radii.md,
          backgroundColor: colors.surfaceAlt,
          color: colors.text,
          paddingHorizontal: space.md,
          fontSize: 16,
        }}
      />
      {!query ? (
        <View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm }}>
            {categories.map((c) => (
              <Chip key={c.id} label={localName(c, locale)} active={c.id === activeCat} onPress={() => setCategoryId(c.id)} />
            ))}
          </ScrollView>
        </View>
      ) : null}
      <FlatList
        key={columns}
        data={items}
        keyExtractor={(i) => i.id}
        numColumns={columns}
        columnWrapperStyle={columns > 1 ? { gap: space.sm } : undefined}
        contentContainerStyle={{ gap: space.sm, paddingBottom: space.xl }}
        keyboardShouldPersistTaps="handled"
        ListEmptyComponent={<P>{t('noItems')}</P>}
        renderItem={({ item }) => {
          const unavailable = item.availability === 'UNAVAILABLE';
          return (
            <Pressable
              disabled={disabled || unavailable}
              onPress={() => onPick(item)}
              style={({ pressed }) => ({
                flex: 1 / columns,
                minHeight: 92,
                borderRadius: radii.lg,
                backgroundColor: colors.surface,
                borderWidth: 1,
                borderColor: colors.border,
                overflow: 'hidden',
                opacity: unavailable ? 0.4 : pressed ? 0.75 : 1,
              })}
            >
              {item.imageUrl ? (
                <Image source={{ uri: item.imageUrl }} style={{ width: '100%', height: 72 }} resizeMode="cover" />
              ) : null}
              <View style={{ padding: space.sm, gap: 4, flex: 1, justifyContent: 'space-between' }}>
                <Text style={{ color: colors.text, fontWeight: '700', fontSize: 15 }} numberOfLines={2}>
                  {localName(item, locale)}
                </Text>
                <Text style={{ color: unavailable ? colors.danger : colors.accent, fontWeight: '700' }}>
                  {unavailable ? ts('unavailable') : format(item.priceAmount)}
                </Text>
              </View>
            </Pressable>
          );
        }}
      />
    </View>
  );
}
