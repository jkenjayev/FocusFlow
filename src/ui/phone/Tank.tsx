import { useEffect, useRef, useState, type CSSProperties, type RefObject } from 'react';
import { surfaceSlope, type TankMark } from '../../core/tank';

export interface TankProps {
  /** 0..1 */
  level: number;
  minutes: string;
  seconds: string;
  /** Read out instead of the big digits. */
  label: string;
  top: string;
  goal: string;
  note: string;
  marks: TankMark[];
  /** Changes when the level jumps (start, next phase): the colour then flows instead of snapping. */
  flowKey: string;
  /** The surface follows the phone's tilt. */
  live: boolean;
}

/** Long enough for the CSS transition of `.tank.flowing`. */
const FLOW_MS = 1000;

/**
 * The phone's timer: a screen full of colour that drains with the time. The face is drawn twice, in ink
 * on the page and in white inside the colour, so the surface cuts straight through the digits.
 */
export function Tank(p: TankProps) {
  const ref = useRef<HTMLDivElement>(null);
  const flowing = useFlow(p.flowKey);
  useSurface(ref, p.live);
  const face = (
    <>
      <p className="tank-top">{p.top}</p>
      <div className={`tank-digits tnum${p.minutes.length > 2 ? ' long' : ''}`}><span>{p.minutes}</span><span>{p.seconds}</span></div>
      <p className="tank-note">{p.note}</p>
      {p.goal && <p className="tank-goal">{p.goal}</p>}
      {p.marks.map((m) => <i key={m.minutes} className="tank-mark tnum" style={{ bottom: `${m.at * 100}%` }}>{m.minutes}</i>)}
    </>
  );
  return (
    <div className={`tank${flowing ? ' flowing' : ''}`} ref={ref} style={{ '--level': p.level.toFixed(4) } as CSSProperties}>
      <span className="sr-only" role="timer" aria-label={p.label} />
      <div className="tank-face">{face}</div>
      <div className="tank-fill" aria-hidden="true"><div className="tank-face">{face}</div></div>
    </div>
  );
}

function useFlow(key: string): boolean {
  const [settled, setSettled] = useState(key);
  useEffect(() => {
    if (settled === key) return;
    const id = setTimeout(() => setSettled(key), FLOW_MS);
    return () => clearTimeout(id);
  }, [key, settled]);
  return settled !== key;
}

/** Keeps the surface level while the phone leans. Writes one CSS variable, only when it visibly changes. */
function useSurface(ref: RefObject<HTMLElement>, on: boolean): void {
  useEffect(() => {
    const el = ref.current;
    if (!on || !el || typeof DeviceMotionEvent === 'undefined' || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    let slope = 0;
    let drawn = 0;
    const onMotion = (e: DeviceMotionEvent) => {
      const g = e.accelerationIncludingGravity;
      slope += 0.12 * (surfaceSlope(g?.x ?? 0, g?.y ?? 0) - slope); // eased: liquid is lazy
      if (Math.abs(slope - drawn) < 0.004) return;
      drawn = slope;
      el.style.setProperty('--slope', slope.toFixed(3));
    };
    window.addEventListener('devicemotion', onMotion);
    return () => {
      window.removeEventListener('devicemotion', onMotion);
      el.style.removeProperty('--slope');
    };
  }, [ref, on]);
}
