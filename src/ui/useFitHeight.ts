import { useEffect } from 'react';

/** Margin the `.pop` card has on each side inside the window (see styles.css). */
const CARD_MARGIN = 6;

/**
 * Tells the native window how tall the page really is, so a quote card or a goal never gets cut
 * off at the bottom. `report` receives a whole number of points; it is called only when the
 * height changes. Does nothing where ResizeObserver does not exist.
 */
export function useFitHeight(selector: string, active: boolean, report: (height: number) => void): void {
  useEffect(() => {
    if (!active || typeof ResizeObserver === 'undefined') return;
    const el = document.querySelector(selector);
    if (!el) return;
    let last = 0;
    const send = () => {
      const h = Math.ceil(el.getBoundingClientRect().height + CARD_MARGIN * 2);
      if (h > 0 && h !== last) {
        last = h;
        report(h);
      }
    };
    send();
    const ro = new ResizeObserver(send);
    ro.observe(el);
    return () => ro.disconnect();
  }, [selector, active, report]);
}
