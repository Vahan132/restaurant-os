import { Suspense } from 'react';

import { SettingsManager } from '@/components/settings/settings-manager';

export default function SettingsPage() {
  return (
    <Suspense fallback={null}>
      <SettingsManager />
    </Suspense>
  );
}
