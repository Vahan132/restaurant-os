'use client';

import { useTranslations } from 'next-intl';

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  body?: string;
  confirmLabel: string;
  cancelLabel?: string;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

/** Touch-friendly modal confirm. Large buttons, tap-outside to cancel. */
export function ConfirmDialog({
  open,
  title,
  body,
  confirmLabel,
  cancelLabel,
  busy,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const tc = useTranslations('common');
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      onClick={onCancel}
    >
      <div
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto overscroll-contain w-full max-w-md rounded-2xl bg-white p-5 sm:p-6 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="text-2xl font-bold text-gray-900">{title}</h2>
        {body ? <p className="mt-2 text-lg text-gray-600">{body}</p> : null}
        <div className="mt-6 flex gap-3">
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            aria-label={cancelLabel ?? tc('cancel')}
            title={cancelLabel ?? tc('cancel')}
            className="flex h-14 w-14 shrink-0 select-none items-center justify-center rounded-xl border border-gray-300 text-xl font-bold text-gray-700 active:scale-[0.98] disabled:opacity-60"
          >
            ✕
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={busy}
            className="h-14 flex-1 select-none rounded-xl bg-gray-900 text-lg font-bold text-white active:scale-[0.98] disabled:opacity-60"
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
