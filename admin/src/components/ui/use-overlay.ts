'use client';

import { useEffect, useRef } from 'react';

/** Open overlays, innermost last — Escape only closes the top one. */
const stack: symbol[] = [];

/**
 * Shared behaviour for modal-style overlays: lock page scroll while open (so
 * the page behind doesn't scroll on touch devices) and close the topmost
 * overlay on Escape.
 */
export function useOverlay(open: boolean, onClose: () => void) {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    const id = Symbol('overlay');
    stack.push(id);
    const { body } = document;
    const prevOverflow = body.style.overflow;
    body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && stack[stack.length - 1] === id) onCloseRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      const i = stack.indexOf(id);
      if (i >= 0) stack.splice(i, 1);
      body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);
}
