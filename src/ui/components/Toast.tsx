import { useEffect } from 'react';

export interface ToastMessage { id: number; text: string; undo?: () => void }

const SHOW_MS = 3200;

/** A short cream message above the bottom bar, with an optional Undo (as in the mockup). */
export function Toast({ toast, onDone }: { toast: ToastMessage | null; onDone: () => void }) {
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(onDone, SHOW_MS);
    return () => clearTimeout(t);
  }, [toast, onDone]);
  // The live region stays mounted so screen readers announce each new message.
  return (
    <div className={`toast${toast ? ' on' : ''}`} role="status" aria-live="polite">
      {toast && (
        <>
          {toast.text}
          {toast.undo && (
            <button type="button" onClick={() => { toast.undo!(); onDone(); }}>Undo</button>
          )}
        </>
      )}
    </div>
  );
}
