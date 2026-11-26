import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Pressable, RefreshControl, Text, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from '@/i18n';
import { axiosInstance, normalizeError, unwrap, type ApiError } from '@/api/mutator';
import type { PinLoginResponse, StaffPickerEntryResponse } from '@/api/generated/model';
import { useAuthStore } from '@/stores/auth';
import { useBranchStore } from '@/stores/branch';
import { getDeviceSecret, useDeviceStore } from '@/stores/device';
import { Button, ErrorState, H1, H2, Loading, P, Row, Screen } from '@/components/ui';
import { PIN_LENGTH, PinDots, PinPad } from '@/components/PinPad';
import { LanguagePicker } from '@/components/LanguagePicker';
import { BrandLogo } from '@/components/BrandLogo';
import { colors, radii, space } from '@/theme';

/**
 * Staff picker + 6-digit PIN (ported from the POS web StaffPickerLogin).
 * Device-authenticated: the enrolled secret goes in X-Device-Secret / body.
 * With `onSwitched` + `onCancel` it doubles as the mid-shift "Change account".
 */
export function StaffLoginScreen({
  onSwitched,
  onCancel,
}: { onSwitched?: () => void; onCancel?: () => void } = {}) {
  const t = useTranslations('staffLogin');
  const tc = useTranslations('common');
  const ts = useTranslations('staff');
  const setSession = useAuthStore((s) => s.setSession);
  const setActiveBranch = useBranchStore((s) => s.setActiveBranch);
  const deviceLabel = useDeviceStore((s) => s.label);
  const [selected, setSelected] = useState<StaffPickerEntryResponse | null>(null);

  const staff = useQuery({
    queryKey: ['staffPicker', getDeviceSecret()],
    queryFn: async () =>
      unwrap<StaffPickerEntryResponse[]>(await axiosInstance.get('/auth/staff-picker')),
    retry: 0,
  });

  const submitPin = useCallback(
    async (pin: string) => {
      if (!selected) return;
      const res = unwrap<PinLoginResponse>(
        await axiosInstance.post('/auth/pin-login', {
          deviceSecret: getDeviceSecret() ?? '',
          userId: selected.id,
          pin,
        }),
      );
      if (res.branchId) setActiveBranch(res.branchId);
      setSession({ accessToken: res.accessToken, refreshToken: res.refreshToken }, res.user);
      onSwitched?.();
    },
    [selected, setSession, setActiveBranch, onSwitched],
  );

  if (selected) {
    return <PinEntry staff={selected} onBack={() => setSelected(null)} onSubmit={submitPin} />;
  }

  return (
    <Screen edges={['top', 'bottom']}>
      <Row style={{ justifyContent: 'space-between', marginBottom: space.md }}>
        <View style={{ flex: 1, gap: 6 }}>
          {!onCancel ? <BrandLogo height={24} style={{ marginBottom: 6 }} /> : null}
          <Text style={{ color: colors.accent, fontWeight: '800' }}>{deviceLabel ?? ts('appName')}</Text>
          <H1>{t('title')}</H1>
          <P>{t('subtitle')}</P>
        </View>
        {onCancel ? (
          <Button small variant="secondary" title={tc('cancel')} onPress={onCancel} />
        ) : (
          <LanguagePicker compact />
        )}
      </Row>
      {staff.isLoading ? (
        <Loading label={t('loading')} />
      ) : staff.isError ? (
        <ErrorState
          message={`${t('loadError')}\n${normalizeError(staff.error).message}`}
          onRetry={() => staff.refetch()}
          retryLabel={t('retry')}
        />
      ) : (
        <FlatList
          data={staff.data ?? []}
          keyExtractor={(s) => s.id}
          numColumns={2}
          columnWrapperStyle={{ gap: space.md }}
          contentContainerStyle={{ gap: space.md, paddingBottom: space.xl }}
          refreshControl={
            <RefreshControl refreshing={staff.isFetching} onRefresh={() => staff.refetch()} tintColor={colors.accent} />
          }
          ListEmptyComponent={<P>{t('empty')}</P>}
          renderItem={({ item }) => (
            <Pressable
              onPress={() => setSelected(item)}
              style={({ pressed }) => [
                {
                  flex: 1,
                  minHeight: 120,
                  borderRadius: radii.lg,
                  backgroundColor: colors.surface,
                  borderWidth: 1,
                  borderColor: colors.border,
                  alignItems: 'center',
                  justifyContent: 'center',
                  padding: space.md,
                  gap: 6,
                },
                pressed && { opacity: 0.8 },
              ]}
            >
              <Avatar name={item.fullName} />
              <Text style={{ color: colors.text, fontSize: 16, fontWeight: '700', textAlign: 'center' }} numberOfLines={2}>
                {item.fullName}
              </Text>
              {item.roleName ? <Text style={{ color: colors.textMuted, fontSize: 13 }}>{item.roleName}</Text> : null}
            </Pressable>
          )}
        />
      )}
    </Screen>
  );
}

export function Avatar({ name, size = 48 }: { name: string; size?: number }) {
  const initials = useMemo(() => {
    const parts = name.trim().split(/\s+/).slice(0, 2);
    return parts.map((p) => p[0]?.toUpperCase() ?? '').join('') || '?';
  }, [name]);
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: colors.accentMuted,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Text style={{ color: colors.accent, fontWeight: '800', fontSize: size * 0.38 }}>{initials}</Text>
    </View>
  );
}

function PinEntry({
  staff,
  onBack,
  onSubmit,
}: {
  staff: StaffPickerEntryResponse;
  onBack: () => void;
  onSubmit: (pin: string) => Promise<void>;
}) {
  const t = useTranslations('staffLogin');
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [lockUntil, setLockUntil] = useState<number | null>(null);
  const [now, setNow] = useState(Date.now());
  const busyRef = useRef(false);

  const locked = lockUntil !== null && lockUntil > now;
  useEffect(() => {
    if (!locked) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [locked]);

  const submit = useCallback(
    async (value: string) => {
      if (busyRef.current) return;
      busyRef.current = true;
      setSubmitting(true);
      setError(null);
      try {
        await onSubmit(value);
      } catch (err) {
        const apiErr = normalizeError(err) as ApiError;
        const lock = lockSeconds(apiErr);
        if (lock) {
          setLockUntil(Date.now() + lock * 1000);
          setNow(Date.now());
        } else {
          setError(apiErr.status === 401 || apiErr.status === 403 ? t('invalidPin') : apiErr.message || t('invalidPin'));
        }
        setPin('');
      } finally {
        busyRef.current = false;
        setSubmitting(false);
      }
    },
    [onSubmit, t],
  );

  return (
    <Screen edges={['top', 'bottom']}>
      <Pressable onPress={onBack} style={{ paddingVertical: space.sm }}>
        <Text style={{ color: colors.textMuted, fontSize: 16, fontWeight: '600' }}>← {t('back')}</Text>
      </Pressable>
      <View style={{ alignItems: 'center', gap: space.sm, marginTop: space.md }}>
        <Avatar name={staff.fullName} size={64} />
        <H2>{staff.fullName}</H2>
        <P>{t('enterPin')}</P>
      </View>
      <PinDots length={pin.length} />
      <View style={{ minHeight: 44, justifyContent: 'center' }}>
        {locked ? (
          <Text style={{ color: colors.warn, textAlign: 'center', fontSize: 15 }}>
            {t('locked', { seconds: Math.ceil(((lockUntil ?? 0) - now) / 1000) })}
          </Text>
        ) : error ? (
          <Text style={{ color: colors.danger, textAlign: 'center', fontSize: 15 }}>{error}</Text>
        ) : submitting ? (
          <P style={{ textAlign: 'center' }}>{t('verifying')}</P>
        ) : null}
      </View>
      <View style={{ maxWidth: 420, width: '100%', alignSelf: 'center' }}>
        <PinPad
          disabled={locked || submitting}
          backspaceLabel={t('backspace')}
          onDigit={(d) => {
            if (pin.length >= PIN_LENGTH) return;
            setError(null);
            const next = pin + d;
            setPin(next);
            if (next.length === PIN_LENGTH) void submit(next);
          }}
          onBackspace={() => setPin((p) => p.slice(0, -1))}
        />
      </View>
    </Screen>
  );
}

function lockSeconds(err: ApiError): number | null {
  const code = (err.code || '').toUpperCase();
  const isLock =
    err.status === 429 || err.status === 423 || code.includes('LOCK') || code.includes('RATE') || code.includes('TOO_MANY');
  if (!isLock) return null;
  const d = (err.details ?? {}) as Record<string, unknown>;
  for (const k of ['retryAfterSeconds', 'retryAfter', 'lockedForSeconds', 'remainingSeconds']) {
    const v = d[k];
    if (typeof v === 'number' && v > 0) return Math.ceil(v);
  }
  return 30;
}
