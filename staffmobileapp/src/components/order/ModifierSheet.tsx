import { useEffect, useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useLocale, useTranslations } from '@/i18n';
import type { MenuItemDetailResponse } from '@/api/generated/model';
import {
  collectSelectedOptionIds,
  computeUnitPrice,
  groupBounds,
  isSelectionValid,
  resolveRules,
  toggleOption,
  type ModifierSelection,
} from '@/lib/modifiers';
import { localName } from '@/lib/localize';
import { useMoney } from '@/lib/useMoney';
import { Button, Field, P, Row, Sheet } from '@/components/ui';
import { QtyStepper } from './QtyStepper';
import { colors, radii, space } from '@/theme';

/** Item configurator: modifier groups (SINGLE/MULTIPLE rules), qty, note. */
export function ModifierSheet({
  item,
  onClose,
  onAdd,
  adding,
}: {
  item: MenuItemDetailResponse | null;
  onClose: () => void;
  onAdd: (args: { quantity: number; selectedOptionIds: string[]; note?: string }) => void;
  adding: boolean;
}) {
  const t = useTranslations('builder');
  const locale = useLocale();
  const { format } = useMoney();
  const [selection, setSelection] = useState<ModifierSelection>({});
  const [qty, setQty] = useState(1);
  const [note, setNote] = useState('');

  useEffect(() => {
    if (!item) return;
    // Pre-select default options.
    const init: ModifierSelection = {};
    for (const g of item.modifierGroups ?? []) {
      const defs = g.options.filter((o) => o.isDefault && o.status !== 'INACTIVE').map((o) => o.id);
      if (defs.length) init[g.id] = resolveRules(g).selectionType === 'SINGLE' ? defs.slice(0, 1) : defs;
    }
    setSelection(init);
    setQty(1);
    setNote('');
  }, [item]);

  const groups = useMemo(() => item?.modifierGroups ?? [], [item]);
  const valid = item ? isSelectionValid(groups, selection) : false;
  const unit = item ? computeUnitPrice(item, selection) : 0;

  return (
    <Sheet
      visible={item !== null}
      onClose={onClose}
      title={item ? localName(item, locale) : ''}
      footer={
        <Button
          title={t('addForPrice', { price: format(unit * qty) })}
          disabled={!valid}
          loading={adding}
          onPress={() =>
            onAdd({ quantity: qty, selectedOptionIds: collectSelectedOptionIds(selection), note: note.trim() || undefined })
          }
        />
      }
    >
      {item?.description ? <P>{item.description}</P> : null}
      {groups.map((g) => {
        const rules = resolveRules(g);
        const { min, max } = groupBounds(g);
        const chosen = selection[g.id] ?? [];
        const hint =
          rules.selectionType === 'SINGLE'
            ? rules.required
              ? t('chooseOne')
              : t('optional')
            : Number.isFinite(max)
              ? min > 0
                ? t('chooseRange', { min, max })
                : t('chooseUpTo', { max })
              : t('optional');
        return (
          <View key={g.id} style={{ gap: space.sm }}>
            <Row style={{ justifyContent: 'space-between' }}>
              <Text style={{ color: colors.text, fontWeight: '700', fontSize: 16 }}>{localName(g, locale)}</Text>
              <Text style={{ color: rules.required ? colors.warn : colors.textMuted, fontSize: 12 }}>{hint}</Text>
            </Row>
            {g.options
              .filter((o) => o.status !== 'INACTIVE')
              .map((o) => {
                const on = chosen.includes(o.id);
                return (
                  <Pressable
                    key={o.id}
                    onPress={() => setSelection((s) => toggleOption(g, s, o.id))}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: space.md,
                      padding: space.md,
                      borderRadius: radii.md,
                      borderWidth: 1,
                      borderColor: on ? colors.accent : colors.border,
                      backgroundColor: on ? colors.accentMuted : colors.surfaceAlt,
                    }}
                  >
                    <Ionicons
                      name={
                        rules.selectionType === 'SINGLE'
                          ? on
                            ? 'radio-button-on'
                            : 'radio-button-off'
                          : on
                            ? 'checkbox'
                            : 'square-outline'
                      }
                      size={22}
                      color={on ? colors.accent : colors.textMuted}
                    />
                    <Text style={{ color: colors.text, flex: 1, fontSize: 15 }}>{localName(o, locale)}</Text>
                    {o.priceDeltaAmount !== 0 ? (
                      <Text style={{ color: colors.textMuted }}>
                        {o.priceDeltaAmount > 0 ? '+' : ''}
                        {format(o.priceDeltaAmount)}
                      </Text>
                    ) : null}
                  </Pressable>
                );
              })}
          </View>
        );
      })}
      <Row style={{ justifyContent: 'space-between' }}>
        <Text style={{ color: colors.textMuted, fontWeight: '700' }}>{t('quantity')}</Text>
        <QtyStepper value={qty} onChange={setQty} />
      </Row>
      <Field label={t('note')} placeholder={t('notePlaceholder')} value={note} onChangeText={setNote} maxLength={500} />
    </Sheet>
  );
}
