'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';

import { useEdgeNodesControllerRevokeNode } from '@/api/generated/edge-nodes/edge-nodes';
import { customInstance } from '@/api/mutator';
import type {
  EdgeNodeResponse,
  RegisterEdgeNodeResponse,
} from '@/api/generated/model';
import { Can } from '@/components/auth/can';
import { HubTokenModal } from '@/components/hubs/hub-token-modal';
import { DownloadHubModal } from '@/components/hubs/download-hub-modal';
import { PairingCodeModal } from '@/components/hubs/pairing-code-modal';
import { RegisterHubModal } from '@/components/hubs/register-hub-modal';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/modal';
import { useConfirm } from '@/components/ui/use-confirm';
import { getErrorMessage } from '@/lib/api-error';
import { usePermission } from '@/lib/auth/use-permission';
import { useBranchContext } from '@/lib/branch/use-branch-context';
import {
  absoluteTime,
  deriveHubStatus,
  hubWarnings,
  relativeTime,
  statusDisplay,
} from '@/lib/hubs/status';
import { useHubs, useHubsInvalidation } from '@/lib/hubs/use-hubs-data';
import { PERMISSIONS } from '@/lib/permissions';
import { toast } from '@/stores/toast';

/** EDGE-UPDATE-1 fields (not yet in the generated client). */
type HubRow = EdgeNodeResponse & {
  updateRequestedAt?: string | null;
  expectedAppVersion?: string;
};

export function HubsManager() {
  const t = useTranslations('hubs');
  const tc = useTranslations('common');
  const locale = useLocale();
  const canManage = usePermission(PERMISSIONS.EDGE_MANAGE, 'restaurant');
  const { accessibleBranches } = useBranchContext();
  const invalidate = useHubsInvalidation();
  const { ask, dialog } = useConfirm();

  const { hubs, isLoading, isError } = useHubs();
  const revoke = useEdgeNodesControllerRevokeNode();

  const [registerOpen, setRegisterOpen] = useState(false);
  const [pairOpen, setPairOpen] = useState(false);
  const [downloadOpen, setDownloadOpen] = useState(false);
  const [tokenResult, setTokenResult] = useState<RegisterEdgeNodeResponse | null>(
    null,
  );
  const [showUpdateSteps, setShowUpdateSteps] = useState(false);

  const now = Date.now();

  const branchName = (hub: EdgeNodeResponse) =>
    accessibleBranches.find((b) => b.id === hub.branchId)?.name || hub.branchId;

  const onRevoke = async (hub: EdgeNodeResponse) => {
    const ok = await ask({
      title: tc('confirm'),
      message: t('confirmRevoke', { name: hub.name }),
      confirmLabel: t('revoke'),
      cancelLabel: tc('cancel'),
      danger: true,
    });
    if (!ok) return;
    try {
      await revoke.mutateAsync({ id: hub.id });
      toast.success(t('toast.revoked'));
      await invalidate();
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };

  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const onUpdateNow = async (hub: EdgeNodeResponse) => {
    setUpdatingId(hub.id);
    try {
      await customInstance<{ updateRequestedAt: string }>({
        url: `/edge-nodes/${hub.id}/update`,
        method: 'POST',
      });
      toast.success(t('updateQueued'));
      await invalidate();
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setUpdatingId(null);
    }
  };

  const rel = (iso: string | null) => relativeTime(iso, now, locale) ?? '—';

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-semibold text-gray-900 sm:text-2xl">{t('title')}</h1>
        <Can permission={PERMISSIONS.EDGE_MANAGE} scope="restaurant">
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="ghost" onClick={() => setRegisterOpen(true)}>
              {t('registerHub')}
            </Button>
            <Button variant="secondary" onClick={() => setPairOpen(true)}>
              {t('generatePairingCode')}
            </Button>
            <Button variant="primary" onClick={() => setDownloadOpen(true)}>
              + {t('downloadPackage')}
            </Button>
          </div>
        </Can>
      </div>

      <p className="text-sm text-gray-500">{t('subtitle')}</p>

      <div className="overflow-x-auto rounded-lg border border-gray-200 bg-white">
        {isLoading ? (
          <div className="space-y-2 p-4">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-10 animate-pulse rounded-md bg-gray-100" />
            ))}
          </div>
        ) : isError ? (
          <p className="py-10 text-center text-sm text-red-600">{t('loadError')}</p>
        ) : hubs.length === 0 ? (
          <p className="py-10 text-center text-sm text-gray-500">{t('noHubs')}</p>
        ) : (
          <table className="w-full min-w-[920px] border-collapse text-sm">
            <thead>
              <tr className="border-b border-gray-200 text-left text-xs uppercase tracking-wide text-gray-500">
                <th className="px-4 py-2 font-medium">{t('branch')}</th>
                <th className="px-4 py-2 font-medium">{t('hubName')}</th>
                <th className="px-4 py-2 font-medium">{t('status')}</th>
                <th className="px-4 py-2 font-medium">{t('lastHeartbeat')}</th>
                <th className="px-4 py-2 font-medium">{t('lastConfigSync')}</th>
                <th className="px-4 py-2 font-medium">{t('lastPush')}</th>
                <th className="px-4 py-2 font-medium">{t('pending')}</th>
                <th className="px-4 py-2 font-medium">{t('versions')}</th>
                <th className="px-4 py-2" />
              </tr>
            </thead>
            <tbody>
              {hubs.map((hub) => {
                const revoked = hub.status === 'REVOKED';
                const warnings = hubWarnings(hub, now);
                const status = deriveHubStatus(hub, now);
                const sd = statusDisplay(status);
                return (
                  <tr key={hub.id} className="border-b border-gray-100 align-top">
                    <td className="px-4 py-2 text-gray-700">{branchName(hub)}</td>
                    <td className="px-4 py-2 font-medium text-gray-800">{hub.name}</td>
                    <td className="px-4 py-2">
                      {revoked ? (
                        <Badge tone="gray">{t('statusRevoked')}</Badge>
                      ) : (
                        <Badge tone={sd.tone}>{t(sd.key)}</Badge>
                      )}
                    </td>
                    <td
                      className={`px-4 py-2 ${
                        !revoked && warnings.offline ? 'text-red-600' : 'text-gray-600'
                      }`}
                      title={absoluteTime(hub.lastHeartbeatAt, locale)}
                    >
                      {rel(hub.lastHeartbeatAt)}
                    </td>
                    <td
                      className="px-4 py-2 text-gray-600"
                      title={absoluteTime(hub.lastSnapshotAt, locale)}
                    >
                      {rel(hub.lastSnapshotAt)}
                    </td>
                    <td
                      className="px-4 py-2 text-gray-600"
                      title={absoluteTime(hub.lastSeenAt, locale)}
                    >
                      {rel(hub.lastSeenAt)}
                    </td>
                    <td className="px-4 py-2">
                      {!revoked && warnings.backlog ? (
                        <Badge tone="amber">{t('pendingBacklog', { count: hub.pendingOutboxCount ?? 0 })}</Badge>
                      ) : (
                        <span className="text-gray-600">{hub.pendingOutboxCount ?? 0}</span>
                      )}
                    </td>
                    <td className="px-4 py-2 text-gray-600">
                      <div
                        className="font-mono text-xs"
                        title={
                          (hub as HubRow).expectedAppVersion
                            ? t('latestVersion', { version: (hub as HubRow).expectedAppVersion ?? '' })
                            : undefined
                        }
                      >
                        {hub.appVersion ?? '—'}
                      </div>
                      {!revoked && hub.updateAvailable && (
                        <Badge tone="amber">{t('updateAvailable')}</Badge>
                      )}
                      {!revoked && (hub as HubRow).updateRequestedAt && (
                        <div
                          className="text-xs text-gray-400"
                          title={absoluteTime((hub as HubRow).updateRequestedAt ?? null, locale)}
                        >
                          {t('updateRequested', { when: rel((hub as HubRow).updateRequestedAt ?? null) })}
                        </div>
                      )}
                      {!revoked && warnings.needsUpdate ? (
                        <div className="text-xs">
                          <span className="font-mono text-amber-700">
                            {hub.schemaVersion ?? '—'}
                          </span>{' '}
                          <button
                            type="button"
                            className="text-brand underline hover:opacity-80"
                            onClick={() => setShowUpdateSteps(true)}
                          >
                            {t('updateSteps')}
                          </button>
                        </div>
                      ) : (
                        <div className="font-mono text-xs text-gray-400">
                          {hub.schemaVersion ?? '—'}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-2">
                      <Can permission={PERMISSIONS.EDGE_MANAGE} scope="restaurant">
                        <div className="flex justify-end gap-1">
                          {!revoked && (
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() => onUpdateNow(hub)}
                              disabled={updatingId === hub.id}
                            >
                              {t('updateNow')}
                            </Button>
                          )}
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => onRevoke(hub)}
                            disabled={revoked || revoke.isPending}
                            title={revoked ? t('alreadyRevoked') : undefined}
                          >
                            {t('revoke')}
                          </Button>
                        </div>
                      </Can>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {!canManage && (
        <p className="rounded-md border border-gray-200 bg-gray-50 px-4 py-2 text-xs text-gray-500">
          {t('readOnly')}
        </p>
      )}

      {registerOpen && (
        <RegisterHubModal
          onClose={() => setRegisterOpen(false)}
          onRegistered={(result) => {
            setRegisterOpen(false);
            setTokenResult(result);
            void invalidate();
          }}
        />
      )}

      {pairOpen && (
        <PairingCodeModal
          onClose={() => {
            setPairOpen(false);
            void invalidate();
          }}
        />
      )}

      {downloadOpen && (
        <DownloadHubModal
          onClose={() => setDownloadOpen(false)}
          onDone={() => {
            setDownloadOpen(false);
            void invalidate();
          }}
        />
      )}

      {tokenResult && (
        <HubTokenModal result={tokenResult} onClose={() => setTokenResult(null)} />
      )}

      {showUpdateSteps && (
        <Modal
          open
          title={t('updateStepsTitle')}
          onClose={() => setShowUpdateSteps(false)}
          footer={
            <Button variant="primary" onClick={() => setShowUpdateSteps(false)}>
              {tc('close')}
            </Button>
          }
        >
          <div className="space-y-2">
            <p className="text-sm text-gray-600">{t('updateStepsIntro')}</p>
            <ol className="list-decimal space-y-1 pl-5 text-sm text-gray-600">
              <li>{t('updateStep1')}</li>
              <li>{t('updateStep2')}</li>
              <li>{t('updateStep3')}</li>
            </ol>
          </div>
        </Modal>
      )}

      {dialog}
    </div>
  );
}
