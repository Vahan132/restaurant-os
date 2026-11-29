import { useEffect, type ReactNode } from 'react';
import { View } from 'react-native';
import { useTranslations } from '@/i18n';
import { useAuthStore } from '@/stores/auth';
import { useBranchStore } from '@/stores/branch';
import { useAccessibleBranches } from '@/lib/useBranches';
import { Button, Card, Centered, ErrorState, H1, H2, Loading, P, Screen } from '@/components/ui';

/** Ported BranchGate: auto-select a single branch, otherwise ask once per device. */
export function BranchGate({ children }: { children: ReactNode }) {
  const t = useTranslations('branch');
  const activeBranchId = useBranchStore((s) => s.activeBranchId);
  const setActiveBranch = useBranchStore((s) => s.setActiveBranch);
  const clearBranch = useBranchStore((s) => s.clearBranch);
  const signOut = useAuthStore((s) => s.clear);
  const { branches, defaultBranchId, isLoading, isError, refetch } = useAccessibleBranches();

  const activeIsValid = Boolean(activeBranchId) && branches.some((b) => b.id === activeBranchId);

  useEffect(() => {
    if (isLoading || isError || activeIsValid) return;
    if (branches.length === 1 && branches[0]) setActiveBranch(branches[0].id);
    else if (activeBranchId) clearBranch();
  }, [isLoading, isError, activeIsValid, branches, activeBranchId, setActiveBranch, clearBranch]);

  if (isLoading) return <Screen><Loading label={t('loading')} /></Screen>;
  if (isError) {
    return (
      <Screen>
        <ErrorState message={t('loadError')} onRetry={() => refetch()} retryLabel={t('retry')} />
        <Button title={t('signOut')} variant="ghost" onPress={signOut} />
      </Screen>
    );
  }
  if (activeIsValid) return <>{children}</>;
  if (branches.length === 0) {
    return (
      <Screen>
        <Centered>
          <H2>{t('noneTitle')}</H2>
          <P style={{ textAlign: 'center' }}>{t('noneBody')}</P>
          <Button title={t('signOut')} variant="ghost" onPress={signOut} />
        </Centered>
      </Screen>
    );
  }
  if (branches.length === 1) return <Screen><Loading /></Screen>;
  return (
    <Screen scroll>
      <H1>{t('pickerTitle')}</H1>
      <P>{t('pickerSubtitle')}</P>
      <View style={{ gap: 12 }}>
        {branches.map((b) => (
          <Card key={b.id} onPress={() => setActiveBranch(b.id)}>
            <H2>{b.name}</H2>
            {b.id === defaultBranchId || b.isDefault ? <P>{t('default')}</P> : null}
          </Card>
        ))}
      </View>
      <Button title={t('signOut')} variant="ghost" onPress={signOut} />
    </Screen>
  );
}
