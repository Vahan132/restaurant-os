import { useCallback, useEffect, useRef, useState } from 'react';
import { Text, View } from 'react-native';
import { useTranslations } from '@/i18n';
import { verifyManager } from '@/lib/approval';
import { colors } from '@/theme';
import { Button, Field, P, Sheet } from './ui';
import { PIN_LENGTH, PinDots, PinPad } from './PinPad';

/**
 * Manager approval (email + password, verified transiently — never stored) and
 * manager PIN step-up for discounts. Same promise-based API as the POS web app,
 * so the ported useOrderActions hook works unchanged.
 */

export type StepUpOutcome =
  | { kind: 'ok' }
  | { kind: 'failed' }
  | { kind: 'lockout'; retryAfterSeconds?: number };

export type StepUpSubmit = (pin: string) => Promise<StepUpOutcome>;

export function useManagerApproval() {
  const [permission, setPermission] = useState<string | null>(null);
  const resolverRef = useRef<((userId: string | null) => void) | null>(null);

  const requestApproval = useCallback((perm: string) => {
    return new Promise<string | null>((resolve) => {
      resolverRef.current = resolve;
      setPermission(perm);
    });
  }, []);

  const finish = useCallback((userId: string | null) => {
    resolverRef.current?.(userId);
    resolverRef.current = null;
    setPermission(null);
  }, []);

  const ApprovalModal = (
    <ManagerApprovalSheet
      permission={permission}
      onApproved={(id) => finish(id)}
      onCancel={() => finish(null)}
    />
  );
  return { requestApproval, ApprovalModal };
}

function ManagerApprovalSheet({
  permission,
  onApproved,
  onCancel,
}: {
  permission: string | null;
  onApproved: (userId: string) => void;
  onCancel: () => void;
}) {
  const t = useTranslations('approval');
  const tc = useTranslations('common');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);

  useEffect(() => {
    if (permission) {
      setEmail('');
      setPassword('');
      setError(null);
    }
  }, [permission]);

  async function submit() {
    if (!permission) return;
    setVerifying(true);
    setError(null);
    const res = await verifyManager(email.trim(), password, permission);
    setVerifying(false);
    if (res.ok) onApproved(res.userId);
    else setError(res.reason === 'BAD_CREDENTIALS' ? t('badCredentials') : t('missingPermission'));
  }

  return (
    <Sheet
      visible={permission !== null}
      onClose={onCancel}
      title={t('title')}
      footer={
        <>
          <Button
            title={verifying ? t('verifying') : t('verify')}
            loading={verifying}
            disabled={!email || !password}
            onPress={submit}
          />
          <Button title={tc('cancel')} variant="secondary" onPress={onCancel} />
        </>
      }
    >
      <P>{t('subtitle')}</P>
      <Field
        label={t('email')}
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="email-address"
        textContentType="username"
      />
      <Field
        label={t('password')}
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        textContentType="password"
      />
      {error ? <Text style={{ color: colors.danger }}>{error}</Text> : null}
    </Sheet>
  );
}

export function useDiscountStepUp() {
  const [submit, setSubmit] = useState<StepUpSubmit | null>(null);
  const resolverRef = useRef<((applied: boolean) => void) | null>(null);

  const requestStepUp = useCallback((onSubmit: StepUpSubmit) => {
    return new Promise<boolean>((resolve) => {
      resolverRef.current = resolve;
      setSubmit(() => onSubmit);
    });
  }, []);

  const finish = useCallback((applied: boolean) => {
    resolverRef.current?.(applied);
    resolverRef.current = null;
    setSubmit(null);
  }, []);

  const StepUpModal = (
    <ManagerPinSheet submit={submit} onAuthorized={() => finish(true)} onCancel={() => finish(false)} />
  );
  return { requestStepUp, StepUpModal };
}

function ManagerPinSheet({
  submit,
  onAuthorized,
  onCancel,
}: {
  submit: StepUpSubmit | null;
  onAuthorized: () => void;
  onCancel: () => void;
}) {
  const t = useTranslations('stepup');
  const tc = useTranslations('common');
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lockUntil, setLockUntil] = useState<number | null>(null);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    if (submit) {
      setPin('');
      setError(null);
    }
  }, [submit]);

  const locked = lockUntil !== null && lockUntil > now;
  useEffect(() => {
    if (!locked) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [locked]);

  async function run(value: string) {
    if (!submit) return;
    setBusy(true);
    setError(null);
    const outcome = await submit(value);
    setBusy(false);
    setPin('');
    if (outcome.kind === 'ok') onAuthorized();
    else if (outcome.kind === 'lockout') {
      setLockUntil(Date.now() + (outcome.retryAfterSeconds ?? 30) * 1000);
      setNow(Date.now());
    } else setError(t('failed'));
  }

  return (
    <Sheet
      visible={submit !== null}
      onClose={onCancel}
      title={t('title')}
      footer={<Button title={tc('cancel')} variant="secondary" onPress={onCancel} />}
    >
      <P>{t('subtitle')}</P>
      <PinDots length={pin.length} />
      <View style={{ minHeight: 22 }}>
        {locked ? (
          <Text style={{ color: colors.warn, textAlign: 'center' }}>
            {t('lockoutCountdown', { seconds: Math.ceil(((lockUntil ?? 0) - now) / 1000) })}
          </Text>
        ) : error ? (
          <Text style={{ color: colors.danger, textAlign: 'center' }}>{error}</Text>
        ) : busy ? (
          <P style={{ textAlign: 'center' }}>{t('authorizing')}</P>
        ) : null}
      </View>
      <PinPad
        disabled={busy || locked}
        onDigit={(d) => {
          if (pin.length >= PIN_LENGTH) return;
          const next = pin + d;
          setPin(next);
          if (next.length === PIN_LENGTH) void run(next);
        }}
        onBackspace={() => setPin((p) => p.slice(0, -1))}
      />
    </Sheet>
  );
}
