import { useEffect, useState } from 'react';
import { useT } from '../useT';

/** A longer breath out than in is what calms you down. */
export const BREATH_MS = { in: 4000, out: 6000 } as const;

/** The breathing guide of a break: a circle that grows for a breath in and shrinks for a breath out. */
export function Breathing() {
  const t = useT();
  const [breath, setBreath] = useState<'out' | 'in'>('out');
  useEffect(() => {
    // The first breath starts a moment after the screen appears.
    const id = setTimeout(() => setBreath(breath === 'in' ? 'out' : 'in'), breath === 'in' ? BREATH_MS.in : BREATH_MS.out);
    return () => clearTimeout(id);
  }, [breath]);
  useEffect(() => {
    const id = setTimeout(() => setBreath('in'), 400);
    return () => clearTimeout(id);
  }, []);
  return (
    <div className="breathing" data-breath={breath}>
      <i aria-hidden="true" />
      <span>{breath === 'in' ? t('phone.breathe.in') : t('phone.breathe.out')}</span>
    </div>
  );
}
