import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import axios from 'axios';
import { Ionicons } from '@expo/vector-icons';
import { useTranslations } from '@/i18n';
import { axiosInstance, normalizeError, unwrap } from '@/api/mutator';
import { normalizeBaseUrl, useEndpointStore } from '@/stores/endpoint';
import { useDeviceStore, type DeviceSurface } from '@/stores/device';
import { Button, Card, Chip, Field, H1, P, Row, Screen } from '@/components/ui';
import { LanguagePicker } from '@/components/LanguagePicker';
import { colors, radii, space } from '@/theme';

/**
 * Device enrollment (mobile version of the POS/KDS DeviceEnrollmentGate).
 * A manager signs in ONLY to authorize POST /devices; the device secret is
 * returned once and kept in the keychain. The manager session is never stored.
 */
export function EnrollScreen() {
  const t = useTranslations('staff.enroll');
  const endpoint = useEndpointStore();
  const enrollDevice = useDeviceStore((s) => s.enroll);

  const [surface, setSurface] = useState<DeviceSurface>('POS');
  const [target, setTarget] = useState<'cloud' | 'hub'>(endpoint.target);
  const [cloudUrl, setCloudUrl] = useState(endpoint.cloudBaseUrl);
  const [hubUrl, setHubUrl] = useState(endpoint.hubBaseUrl ?? '');
  const [label, setLabel] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [testState, setTestState] = useState<'idle' | 'ok' | 'fail' | 'testing'>('idle');

  /** Persist the chosen server so every call (incl. the ones below) uses it. */
  function applyEndpoint(): string | null {
    const url = normalizeBaseUrl(target === 'hub' ? hubUrl : cloudUrl);
    if (!url) {
      setError(t('errorServer'));
      return null;
    }
    if (target === 'hub') endpoint.setHub(url);
    else endpoint.setCloud(url);
    return url;
  }

  async function testConnection() {
    const url = applyEndpoint();
    if (!url) return;
    setTestState('testing');
    try {
      await axios.get(`${url}/health`, { timeout: 6000 });
      setTestState('ok');
    } catch (e) {
      // Any HTTP answer means the server is there (some deployments guard /health).
      setTestState(axios.isAxiosError(e) && e.response ? 'ok' : 'fail');
    }
  }

  async function tryHubKey() {
    const url = applyEndpoint();
    if (!url) return;
    setBusy(true);
    setError(null);
    try {
      const res = await axios.get(`${url}/edge/device-key`, { params: { surface }, timeout: 6000 });
      const key = unwrap<{ deviceSecret?: string }>(res);
      if (!key?.deviceSecret) throw new Error('no key');
      await enrollDevice(key.deviceSecret, surface, label.trim() || 'Hub device');
    } catch (e) {
      setError(normalizeError(e).message || t('error'));
    } finally {
      setBusy(false);
    }
  }

  async function submit() {
    setError(null);
    const trimmed = label.trim();
    if (!trimmed) {
      setError(t('errorLabelRequired'));
      return;
    }
    if (!applyEndpoint()) return;
    setBusy(true);
    try {
      const session = unwrap<{ accessToken: string }>(
        await axiosInstance.post('/auth/login', { email: email.trim(), password }),
      );
      const enrolled = unwrap<{ secret: string; device?: { surface?: string } }>(
        await axiosInstance.post(
          '/devices',
          { surface, label: trimmed },
          { headers: { Authorization: `Bearer ${session.accessToken}` } },
        ),
      );
      // The manager session is dropped here (never persisted).
      await enrollDevice(enrolled.secret, surface, trimmed);
    } catch (e) {
      const err = normalizeError(e);
      if (err.status === 401) setError(t('errorBadCredentials'));
      else if (err.status === 403) setError(err.message || t('errorNoCapability'));
      else setError(err.message || t('error'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen scroll edges={['top', 'bottom']}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Text style={{ color: colors.accent, fontWeight: '800', fontSize: 16 }}>ArtRestOS</Text>
        <LanguagePicker compact />
      </Row>
      <H1>{t('title')}</H1>
      <P>{t('subtitle')}</P>

      <Text style={labelStyle}>{t('mode')}</Text>
      <View style={{ gap: space.sm }}>
        <ModeCard
          icon="restaurant-outline"
          title={t('modePos')}
          hint={t('modePosHint')}
          active={surface === 'POS'}
          onPress={() => setSurface('POS')}
        />
        <ModeCard
          icon="flame-outline"
          title={t('modeKds')}
          hint={t('modeKdsHint')}
          active={surface === 'KDS'}
          onPress={() => setSurface('KDS')}
        />
      </View>

      <Text style={labelStyle}>{t('server')}</Text>
      <Row>
        <Chip label={t('serverCloud')} active={target === 'cloud'} onPress={() => setTarget('cloud')} />
        <Chip label={t('serverHub')} active={target === 'hub'} onPress={() => setTarget('hub')} />
      </Row>
      {target === 'cloud' ? (
        <Field
          label={t('apiUrl')}
          hint={t('apiUrlHint')}
          value={cloudUrl}
          onChangeText={(v) => {
            setCloudUrl(v);
            setTestState('idle');
          }}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
        />
      ) : (
        <Field
          label={t('hubUrl')}
          hint={t('hubUrlHint')}
          value={hubUrl}
          onChangeText={(v) => {
            setHubUrl(v);
            setTestState('idle');
          }}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
        />
      )}
      <Row>
        <Button small variant="secondary" title={t('test')} loading={testState === 'testing'} onPress={testConnection} />
        {testState === 'ok' ? <Text style={{ color: colors.success }}>{t('testOk')}</Text> : null}
        {testState === 'fail' ? <Text style={{ color: colors.danger }}>{t('testFail')}</Text> : null}
      </Row>

      <Field
        label={t('deviceLabel')}
        placeholder={t('deviceLabelPlaceholder')}
        value={label}
        onChangeText={setLabel}
        maxLength={200}
      />
      <P style={{ marginTop: space.sm }}>{t('managerHint')}</P>
      <Field
        label={t('managerEmail')}
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="email-address"
        textContentType="username"
      />
      <Field
        label={t('managerPassword')}
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        textContentType="password"
      />
      {error ? <Text style={{ color: colors.danger, fontSize: 15 }}>{error}</Text> : null}
      <Button
        title={busy ? t('enrolling') : t('enroll')}
        loading={busy}
        disabled={!email || !password}
        onPress={submit}
      />
      {target === 'hub' ? (
        <Button title={t('useHubKey')} variant="ghost" disabled={busy} onPress={tryHubKey} />
      ) : null}
    </Screen>
  );
}

const labelStyle = { color: colors.textMuted, fontSize: 13, fontWeight: '700' as const, marginTop: space.sm };

function ModeCard({
  icon,
  title,
  hint,
  active,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  hint: string;
  active: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable onPress={onPress}>
      <Card
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: space.md,
          borderColor: active ? colors.accent : colors.border,
          borderWidth: active ? 2 : 1,
        }}
      >
        <View
          style={{
            width: 44,
            height: 44,
            borderRadius: radii.md,
            backgroundColor: active ? colors.accentMuted : colors.surfaceAlt,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Ionicons name={icon} size={24} color={active ? colors.accent : colors.textMuted} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={{ color: colors.text, fontSize: 16, fontWeight: '700' }}>{title}</Text>
          <Text style={{ color: colors.textMuted, fontSize: 13 }}>{hint}</Text>
        </View>
        <Ionicons
          name={active ? 'radio-button-on' : 'radio-button-off'}
          size={22}
          color={active ? colors.accent : colors.textFaint}
        />
      </Card>
    </Pressable>
  );
}
