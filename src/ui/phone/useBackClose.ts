import { useEffect, useRef } from 'react';

/** Marks our own history entry. */
const KEY = 'focusflowLayer';
const hasLayer = () => (history.state as Record<string, unknown> | null)?.[KEY] === true;
/** Taking the entry out waits a moment, so one layer that replaces another simply takes over its entry. */
let removal: ReturnType<typeof setTimeout> | null = null;

/** The phone's Back button (or gesture) closes what is open instead of leaving the app. */
export function useBackClose(open: boolean, close: () => void): void {
  const latest = useRef(close);
  latest.current = close;
  useEffect(() => {
    if (!open) return;
    if (removal !== null) clearTimeout(removal);
    removal = null;
    if (!hasLayer()) history.pushState({ [KEY]: true }, '');
    const onBack = () => latest.current();
    window.addEventListener('popstate', onBack);
    return () => {
      window.removeEventListener('popstate', onBack);
      removal = setTimeout(() => {
        removal = null;
        // Closed with a button. After Back the entry is already gone.
        if (hasLayer()) history.back();
      });
    };
  }, [open]);
}
