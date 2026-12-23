import { useEffect, useId, useRef, type ReactNode } from 'react';
import { useBackClose } from './useBackClose';

/** A panel that comes up from the bottom, within reach of the thumb. Back, Esc or a tap above closes it. */
export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const id = useId();
  const panel = useRef<HTMLDivElement>(null);
  useBackClose(true, onClose);
  useEffect(() => panel.current?.focus(), []);
  return (
    <div className="sheet-wrap" onClick={(e) => e.target === e.currentTarget && onClose()} onKeyDown={(e) => e.key === 'Escape' && onClose()}>
      <div className="sheet" role="dialog" aria-labelledby={id} tabIndex={-1} ref={panel}>
        <h2 id={id}>{title}</h2>
        {children}
      </div>
    </div>
  );
}
