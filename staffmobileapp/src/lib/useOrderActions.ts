
import { useCallback } from 'react';
import { useRouter } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslations } from '@/i18n';
import {
  useOrdersControllerDiscount,
  useOrdersControllerClearDiscount,
  useOrdersControllerCancelOrderItem,
  useOrdersControllerCancel,
  useOrdersControllerMove,
  useOrdersControllerServe,
  getOrdersControllerGetQueryKey,
} from '@/api/generated/orders/orders';
import type { ApplyDiscountDtoType, OrderResponse } from '@/api/generated/model';
import type { ApiError } from '@/api/mutator';
import { toast } from '@/lib/toast';
import { useSettings } from '@/lib/useSettings';
import { useFloorDataInvalidator } from '@/lib/useActiveOrders';
import { PERMISSIONS, useEffectivePermissions } from '@/lib/permissions';
import { getDeviceSecret } from '@/stores/device';
import type { StepUpOutcome, StepUpSubmit } from '@/components/approval';

type RequestApproval = (permission: string) => Promise<string | null>;
type RequestStepUp = (submit: StepUpSubmit) => Promise<boolean>;

/** Best-effort cooldown seconds from a 429, when the backend provides one. */
function retryAfterSeconds(err: ApiError): number | undefined {
  const details = err.details as { retryAfterSeconds?: number; retryAfter?: number } | undefined;
  const raw = details?.retryAfterSeconds ?? details?.retryAfter;
  return typeof raw === 'number' && raw > 0 ? Math.ceil(raw) : undefined;
}

/**
 * Order-management actions: discount, cancel item / order, move table, mark served.
 * Each action is gated by BOTH its permission and the relevant settings toggle,
 * and runs the manager-approval flow when the matching approval toggle is on.
 * Mutations write the returned order into cache and invalidate as a safety net.
 */
export function useOrderActions(
  orderId: string,
  requestApproval: RequestApproval,
  requestStepUp: RequestStepUp,
) {
  const t = useTranslations('actions');
  const router = useRouter();
  const queryClient = useQueryClient();
  const permissions = useEffectivePermissions();
  const { data: settings } = useSettings();
  const invalidateFloor = useFloorDataInvalidator();

  const discount = useOrdersControllerDiscount();
  const clearDiscount = useOrdersControllerClearDiscount();
  const cancelItemM = useOrdersControllerCancelOrderItem();
  const cancelOrderM = useOrdersControllerCancel();
  const moveM = useOrdersControllerMove();
  const serveM = useOrdersControllerServe();

  const can = useCallback((perm: string) => permissions.includes(perm), [permissions]);

  const writeOrder = useCallback(
    (order: OrderResponse) => queryClient.setQueryData(getOrdersControllerGetQueryKey(orderId), order),
    [queryClient, orderId],
  );
  const refetch = useCallback(
    () => queryClient.invalidateQueries({ queryKey: getOrdersControllerGetQueryKey(orderId) }),
    [queryClient, orderId],
  );

  // --- gating (permission AND settings toggle) ---
  const allowDiscounts = settings?.allowDiscounts ?? false;
  const allowCancellation = settings?.allowOrderCancellation ?? false;
  const holdsDiscount = can(PERMISSIONS.DISCOUNT_APPLY);
  const canDiscount = holdsDiscount && allowDiscounts;
  const canCancel = can(PERMISSIONS.ORDER_CANCEL) && allowCancellation;
  const canEdit = can(PERMISSIONS.ORDER_EDIT);
  // A non-holder may still *attempt* a discount: the order editor opens the
  // manager-PIN step-up. They authorize via a manager's PIN, never by logging in.
  const canRequestDiscount = (holdsDiscount || canEdit) && allowDiscounts;

  /** Resolve approvedByUserId when a toggle requires it; returns undefined if not needed, null if aborted. */
  const resolveApproval = useCallback(
    async (required: boolean, permission: string): Promise<string | null | undefined> => {
      if (!required) return undefined;
      return requestApproval(permission);
    },
    [requestApproval],
  );

  const applyDiscount = useCallback(
    async (args: { type: ApplyDiscountDtoType; value: number }) => {
      if (!allowDiscounts) {
        toast.error(t('notAllowed'), t('discountsDisabled'));
        return;
      }

      // --- Step-up path: caller lacks DISCOUNT_APPLY ---------------------------
      // Open the manager-PIN modal (no name picker, no re-login). The requesting
      // user's session is untouched; the device secret + manager PIN authorize
      // the discount on the enrolled terminal. Errors surface inside the modal.
      if (!holdsDiscount) {
        if (!canEdit) {
          toast.error(t('notAllowed'), t('editDisabled'));
          return;
        }
        const applied = await requestStepUp(async (pin): Promise<StepUpOutcome> => {
          const deviceSecret = getDeviceSecret();
          // Not enrolled / secret gone — present as a generic failure, never
          // disclosing which factor was missing, and don't hit the endpoint.
          if (!deviceSecret) return { kind: 'failed' };
          try {
            const order = await discount.mutateAsync({
              id: orderId,
              data: {
                type: args.type,
                value: args.value,
                authorization: { deviceSecret, pin },
              },
            });
            writeOrder(order);
            return { kind: 'ok' };
          } catch (err) {
            const apiErr = err as ApiError;
            // Device rate-limited → lockout/cooldown; pad disables itself so the
            // counter can't hammer the endpoint.
            if (apiErr?.status === 429) {
              return { kind: 'lockout', retryAfterSeconds: retryAfterSeconds(apiErr) };
            }
            // 403 (bad PIN, wrong/revoked device, no authority) → generic.
            return { kind: 'failed' };
          }
        });
        if (applied) toast.success(t('discountApplied'));
        return;
      }

      // --- Direct path: caller holds DISCOUNT_APPLY ---------------------------
      const approvedByUserId = await resolveApproval(
        Boolean(settings?.requireApprovalForDiscount),
        PERMISSIONS.DISCOUNT_APPLY,
      );
      if (approvedByUserId === null) return; // aborted / failed
      try {
        const order = await discount.mutateAsync({
          id: orderId,
          data: { type: args.type, value: args.value, ...(approvedByUserId ? { approvedByUserId } : {}) },
        });
        writeOrder(order);
        toast.success(t('discountApplied'));
      } catch (err) {
        toast.error(t('discountFailed'), (err as ApiError)?.message);
        refetch();
      }
    },
    [
      allowDiscounts,
      holdsDiscount,
      canEdit,
      requestStepUp,
      resolveApproval,
      settings,
      discount,
      orderId,
      writeOrder,
      refetch,
      t,
    ],
  );

  const removeDiscount = useCallback(async () => {
    if (!can(PERMISSIONS.DISCOUNT_APPLY)) return;
    try {
      const order = await clearDiscount.mutateAsync({ id: orderId });
      writeOrder(order);
      toast.success(t('discountRemoved'));
    } catch (err) {
      toast.error(t('discountFailed'), (err as ApiError)?.message);
      refetch();
    }
  }, [can, clearDiscount, orderId, writeOrder, refetch, t]);

  const cancelItem = useCallback(
    async (itemId: string, reason: string) => {
      if (!canCancel) {
        toast.error(t('notAllowed'), t('cancellationDisabled'));
        return;
      }
      const approvedByUserId = await resolveApproval(
        Boolean(settings?.requireApprovalForCancellation),
        PERMISSIONS.ORDER_CANCEL,
      );
      if (approvedByUserId === null) return;
      try {
        const order = await cancelItemM.mutateAsync({
          id: orderId,
          itemId,
          data: { reason, ...(approvedByUserId ? { approvedByUserId } : {}) },
        });
        writeOrder(order);
        toast.success(t('itemCancelled'));
      } catch (err) {
        toast.error(t('cancelFailed'), (err as ApiError)?.message);
        refetch();
      }
    },
    [canCancel, resolveApproval, settings, cancelItemM, orderId, writeOrder, refetch, t],
  );

  const cancelOrder = useCallback(
    async (reason: string) => {
      if (!canCancel) {
        toast.error(t('notAllowed'), t('cancellationDisabled'));
        return;
      }
      const approvedByUserId = await resolveApproval(
        Boolean(settings?.requireApprovalForCancellation),
        PERMISSIONS.ORDER_CANCEL,
      );
      if (approvedByUserId === null) return;
      try {
        await cancelOrderM.mutateAsync({
          id: orderId,
          data: { reason, ...(approvedByUserId ? { approvedByUserId } : {}) },
        });
        invalidateFloor(); // table released in flow-driven mode
        toast.success(t('orderCancelled'));
        router.replace('/tables');
      } catch (err) {
        toast.error(t('cancelFailed'), (err as ApiError)?.message);
        refetch();
      }
    },
    [canCancel, resolveApproval, settings, cancelOrderM, orderId, invalidateFloor, router, refetch, t],
  );

  const moveTable = useCallback(
    async (tableId: string) => {
      if (!can(PERMISSIONS.ORDER_MOVE_TABLE)) {
        toast.error(t('notAllowed'), t('editDisabled'));
        return;
      }
      try {
        const order = await moveM.mutateAsync({ id: orderId, data: { tableId } });
        writeOrder(order);
        invalidateFloor();
        toast.success(t('movedTable'));
      } catch (err) {
        const apiErr = err as ApiError;
        // 409 (or any rejection) on an occupied target — surface clearly.
        const msg = apiErr?.status === 409 ? t('moveConflict') : apiErr?.message;
        toast.error(t('moveFailed'), msg);
        refetch();
      }
    },
    [can, moveM, orderId, writeOrder, invalidateFloor, refetch, t],
  );

  const markServed = useCallback(async () => {
    if (!canEdit) {
      toast.error(t('notAllowed'), t('editDisabled'));
      return;
    }
    try {
      const order = await serveM.mutateAsync({ id: orderId });
      writeOrder(order);
      toast.success(t('served'));
    } catch (err) {
      toast.error(t('serveFailed'), (err as ApiError)?.message);
      refetch();
    }
  }, [canEdit, serveM, orderId, writeOrder, refetch, t]);

  return {
    applyDiscount,
    removeDiscount,
    cancelItem,
    cancelOrder,
    moveTable,
    markServed,
    // gating
    canDiscount,
    canRequestDiscount,
    canCancel,
    canEdit,
    allowDiscounts,
    allowCancellation,
    settingsLoaded: Boolean(settings),
    // busy
    discounting: discount.isPending || clearDiscount.isPending,
    moving: moveM.isPending,
    serving: serveM.isPending,
    cancelling: cancelItemM.isPending || cancelOrderM.isPending,
  };
}
