'use client';

import { useEffect } from 'react';
import { reportError } from '@/lib/monitor';

/**
 * MONITOR-1 — shown instead of a blank "Application error" screen when a page
 * crashes while rendering. The crash (with the user's last steps) is reported to
 * Platform Admin → Monitoring; the user can retry or reload.
 */
export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    reportError(error, {
      type: 'render-crash',
      level: 'ERROR',
      context: error.digest ? { digest: error.digest } : undefined,
    });
  }, [error]);

  return (
    <div
      role="alert"
      style={{
        minHeight: '60vh',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 12,
        padding: 24,
        textAlign: 'center',
        fontFamily: 'system-ui, sans-serif',
      }}
    >
      <p style={{ fontSize: 18, fontWeight: 600, margin: 0 }}>Ինչ-որ բան սխալ գնաց</p>
      <p style={{ fontSize: 14, color: '#6b7280', margin: 0 }}>
        Что-то пошло не так · Something went wrong
      </p>
      <p style={{ fontSize: 13, color: '#9ca3af', margin: 0 }}>
        The problem was reported to our team automatically.
      </p>
      <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
        <button
          type="button"
          onClick={() => reset()}
          style={{
            padding: '8px 16px',
            borderRadius: 8,
            border: '1px solid #d1d5db',
            background: '#fff',
            cursor: 'pointer',
          }}
        >
          Try again
        </button>
        <button
          type="button"
          onClick={() => window.location.reload()}
          style={{
            padding: '8px 16px',
            borderRadius: 8,
            border: 0,
            background: '#111827',
            color: '#fff',
            cursor: 'pointer',
          }}
        >
          Reload
        </button>
      </div>
      {error.digest ? (
        <p style={{ fontSize: 11, color: '#9ca3af', margin: 0 }}>Ref: {error.digest}</p>
      ) : null}
    </div>
  );
}
