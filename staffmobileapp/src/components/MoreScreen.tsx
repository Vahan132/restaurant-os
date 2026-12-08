import { useState } from 'react';
import { Alert, Modal, Pressable, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useTranslations } from '@/i18n';
import { useAuthStore } from '@/stores/auth';
import { useDeviceStore } from '@/stores/device';
import { useEndpointStore, resolveApiBaseUrl } from '@/stores/endpoint';
import { useBranchStore } from '@/stores/branch';
import { useStationStore } from '@/stores/station';
import { useAccessibleBranches, useActiveBranch } from '@/lib/useBranches';
import { PERMISSIONS, useEffectivePermissions } from '@/lib/permissions';
import { hdmDevice } from '@/lib/hdmDevice';
import { normalizeError } from '@/api/mutator';
import { toast } from '@/lib/toast';
import { resetDevice, signOut } from '@/lib/session';
import { APP_VERSION } from '@/config';
import { Card, Chip, H1, P, Row, Screen } from '@/components/ui';
import { LanguagePicker } from '@/components/LanguagePicker';
import { BrandLogo } from '@/components/BrandLogo';
import { ConnectionDot } from '@/components/ConnectionDot';
import { Avatar, StaffLoginScreen } from '@/components/gates/StaffLoginScreen';
import { colors, radii, space } from '@/theme';
import { useFeature } from '@/lib/useFeatures';

/** Settings / account screen shared by POS and Kitchen devices. */
export function MoreScreen() {
  const t = useTranslations('staff.more');
  const tk = useTranslations('staff.kitchen');
  const tb = useTranslations('branch');
  const tc = useTranslations('common');
  const tsr = useTranslations('shiftReport');
  const router = useRouter();
  const user = useAuthStore((s) => s.user);
  const device = useDeviceStore();
  const endpointTarget = useEndpointStore((s) => s.target);
  const branch = useActiveBranch();
  const { branches } = useAccessibleBranches();
  const setActiveBranch = useBranchStore((s) => s.setActiveBranch);
  const station = useStationStore();
  const perms = useEffectivePermissions();
  const [switching, setSwitching] = useState(false);

  const canShift = perms.includes(PERMISSIONS.REPORTS_SHIFT_VIEW);
  // FEATURES-1: HDM tools only when fiscal receipts are part of the plan.
  const fiscalOn = useFeature('FISCAL_HDM');
  const canFiscal = perms.includes(PERMISSIONS.FISCAL_RECEIPT_PRINT) && fiscalOn;
  const canZ = perms.includes(PERMISSIONS.REPORTS_VIEW);

  async function hdm(fn: () => Promise<unknown>) {
    try {
      await fn();
      toast.success(t('hdmDone'));
    } catch (e) {
      const err = normalizeError(e);
      toast.error(t('hdmFailed'), err.status === 409 ? t('hdmHubOnly') : err.message);
    }
  }

  return (
    <Screen scroll>
      <H1>{t('title')}</H1>
      <Card style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
        <Avatar name={user?.fullName ?? '?'} />
        <View style={{ flex: 1 }}>
          <P>{t('signedInAs')}</P>
          <Text style={{ color: colors.text, fontSize: 18, fontWeight: '800' }}>{user?.fullName ?? '—'}</Text>
        </View>
        <ConnectionDot />
      </Card>

      <Section>
        <Item icon="people-outline" label={t('switchUser')} onPress={() => setSwitching(true)} />
        {device.surface === 'POS' && canShift ? (
          <Item icon="stats-chart-outline" label={tsr('title')} onPress={() => router.push('/shift-report')} />
        ) : null}
        {device.surface === 'KDS' ? (
          <>
            <Item
              icon="flame-outline"
              label={`${t('station')}: ${station.station ? tk(`station.${station.station}`) : '—'}`}
              onPress={() => station.setStation(null)}
              trailing={t('changeStation')}
            />
            <Item
              icon={station.muted ? 'volume-mute-outline' : 'volume-high-outline'}
              label={t('sound')}
              onPress={() => station.setMuted(!station.muted)}
              trailing={station.muted ? t('off') : t('on')}
            />
          </>
        ) : null}
      </Section>

      {branches.length > 1 ? (
        <Section title={t('branch')}>
          <Row style={{ flexWrap: 'wrap', padding: space.sm }}>
            {branches.map((b) => (
              <Chip
                key={b.id}
                label={b.name}
                active={b.id === branch?.id}
                onPress={() => {
                  if (b.id === branch?.id) return;
                  Alert.alert(tb('confirmTitle'), tb('confirmBody', { branch: b.name }), [
                    { text: tc('cancel'), style: 'cancel' },
                    {
                      text: tb('confirmSwitch'),
                      onPress: () => {
                        setActiveBranch(b.id);
                        toast.success(tb('switchedTitle'), tb('switchedBody'));
                      },
                    },
                  ]);
                }}
              />
            ))}
          </Row>
        </Section>
      ) : null}

      {device.surface === 'POS' && canFiscal ? (
        <Section title={t('fiscalDevice')}>
          <Item icon="print-outline" label={t('printLastCopy')} onPress={() => hdm(hdmDevice.printLastCopy)} />
          <Item icon="document-text-outline" label={t('xReport')} onPress={() => hdm(hdmDevice.xReport)} />
          {canZ ? (
            <Item
              icon="lock-closed-outline"
              label={t('zReport')}
              onPress={() =>
                Alert.alert(t('zReport'), t('zReportConfirm'), [
                  { text: tc('cancel'), style: 'cancel' },
                  { text: tc('confirm'), style: 'destructive', onPress: () => hdm(hdmDevice.zReport) },
                ])
              }
            />
          ) : null}
        </Section>
      ) : null}

      <Section title={t('language')}>
        <View style={{ padding: space.sm }}>
          <LanguagePicker />
        </View>
      </Section>

      <Section title={t('device')}>
        <Info label={t('device')} value={device.label ?? '—'} />
        <Info label={t('deviceMode')} value={device.surface ?? '—'} />
        <Info label={t('branch')} value={branch?.name ?? '—'} />
        <Info label={t('server')} value={`${endpointTarget === 'hub' ? 'Hub · ' : ''}${resolveApiBaseUrl()}`} />
        <Info label={t('version')} value={APP_VERSION} />
      </Section>

      <Section>
        <Item icon="log-out-outline" label={t('signOut')} onPress={() => void signOut()} />
        <Item
          icon="trash-outline"
          danger
          label={t('unenroll')}
          onPress={() =>
            Alert.alert(t('unenrollTitle'), t('unenrollBody'), [
              { text: tc('cancel'), style: 'cancel' },
              { text: t('unenroll'), style: 'destructive', onPress: () => void resetDevice() },
            ])
          }
        />
      </Section>

      <View style={{ alignItems: 'center', paddingVertical: space.lg, gap: 6 }}>
        <BrandLogo height={22} />
        <P style={{ fontSize: 12 }}>
          {t('version')} {APP_VERSION}
        </P>
      </View>

      <Modal visible={switching} animationType="slide" onRequestClose={() => setSwitching(false)}>
        <View style={{ flex: 1, backgroundColor: colors.bg }}>
          <StaffLoginScreen onSwitched={() => setSwitching(false)} onCancel={() => setSwitching(false)} />
        </View>
      </Modal>
    </Screen>
  );
}

function Section({ title, children }: { title?: string; children: React.ReactNode }) {
  return (
    <View style={{ gap: 6 }}>
      {title ? (
        <Text style={{ color: colors.textMuted, fontWeight: '700', fontSize: 13, textTransform: 'uppercase', marginLeft: 4 }}>
          {title}
        </Text>
      ) : null}
      <View style={{ backgroundColor: colors.surface, borderRadius: radii.lg, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' }}>
        {children}
      </View>
    </View>
  );
}

function Item({
  icon,
  label,
  onPress,
  danger,
  trailing,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
  danger?: boolean;
  trailing?: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.md,
        padding: space.lg,
        backgroundColor: pressed ? colors.surfaceAlt : 'transparent',
      })}
    >
      <Ionicons name={icon} size={22} color={danger ? colors.danger : colors.text} />
      <Text style={{ flex: 1, color: danger ? colors.danger : colors.text, fontSize: 16, fontWeight: '600' }}>{label}</Text>
      {trailing ? <Text style={{ color: colors.textMuted }}>{trailing}</Text> : null}
      <Ionicons name="chevron-forward" size={18} color={colors.textFaint} />
    </Pressable>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flexDirection: 'row', padding: space.md, paddingHorizontal: space.lg, gap: space.md }}>
      <Text style={{ color: colors.textMuted, width: 90 }}>{label}</Text>
      <Text style={{ color: colors.text, flex: 1 }} selectable>
        {value}
      </Text>
    </View>
  );
}
