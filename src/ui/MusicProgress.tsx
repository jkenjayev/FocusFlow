import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { formatClock } from '../core/format';
import { translate, type Lang } from '../i18n';

/** Keyboard step for the seek bar, in seconds. */
export const SEEK_STEP = 5;

/** Where a click at `clientX` lands on a bar that starts at `left` and is `width` wide: 0..1. */
export function seekFraction(clientX: number, left: number, width: number): number {
  if (!(width > 0)) return 0;
  return Math.min(1, Math.max(0, (clientX - left) / width));
}

/** The whole second a fraction of the video points at (never the very end, so the video does not just stop). */
export function seekSeconds(fraction: number, total: number): number {
  return Math.min(Math.max(0, Math.floor(total) - 1), Math.max(0, Math.floor(fraction * total)));
}

/**
 * How far the video has played: a thin bar that extends as it plays, with "elapsed / length" under it.
 * With `onSeek` the bar can be clicked or dragged (or moved with the arrow keys) to jump to any part
 * of the video. A live stream has no length, so it shows "Live" and cannot be moved.
 * Nothing is shown before the first report.
 */
export function MusicProgress({ position, duration, lang = 'en', onSeek }: { position?: number | null; duration?: number | null; lang?: Lang; onSeek?: (seconds: number) => void }) {
  const hasLength = typeof duration === 'number' && duration > 0;
  const barRef = useRef<HTMLDivElement>(null);
  // While dragging, and briefly after letting go, the bar shows the chosen spot instead of the
  // last report (which still says the old position for up to a second).
  const [chosen, setChosen] = useState<number | null>(null);
  const [dragging, setDragging] = useState(false);
  const holdTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (holdTimer.current) clearTimeout(holdTimer.current); }, []);

  if (!hasLength && typeof position !== 'number') return null;
  if (!hasLength) {
    return (
      <div className="music-progress live">
        <span className="music-live">{translate(lang, 'windows.music.live')}</span>
        <span className="tnum">{formatClock(position as number)}</span>
      </div>
    );
  }
  const total = duration as number;
  const reported = Math.min(total, Math.max(0, position ?? 0));
  const done = chosen ?? reported;
  const pct = Math.round((done / total) * 1000) / 10;

  const at = (clientX: number): number => {
    const r = barRef.current?.getBoundingClientRect();
    return seekSeconds(seekFraction(clientX, r?.left ?? 0, r?.width ?? 0), total);
  };
  const hold = () => {
    if (holdTimer.current) clearTimeout(holdTimer.current);
    holdTimer.current = setTimeout(() => setChosen(null), 1500);
  };
  const commit = (seconds: number) => {
    setChosen(seconds);
    onSeek?.(seconds);
    hold();
  };
  const down = (e: PointerEvent<HTMLDivElement>) => {
    if (!onSeek || e.button > 0) return;
    if (holdTimer.current) clearTimeout(holdTimer.current);
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* not every environment has it */ }
    setDragging(true);
    setChosen(at(e.clientX));
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    if (dragging) setChosen(at(e.clientX));
  };
  const up = (e: PointerEvent<HTMLDivElement>) => {
    if (!dragging) return;
    setDragging(false);
    commit(at(e.clientX));
  };
  const key = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!onSeek) return;
    const step = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? SEEK_STEP : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -SEEK_STEP : 0;
    if (step === 0 && e.key !== 'Home' && e.key !== 'End') return;
    e.preventDefault();
    const to = e.key === 'Home' ? 0 : e.key === 'End' ? Math.max(0, Math.floor(total) - 1) : Math.min(Math.max(0, Math.floor(total) - 1), Math.max(0, Math.floor(done) + step));
    commit(to);
  };

  const label = translate(lang, 'windows.music.progress');
  return (
    <div className="music-progress">
      {onSeek ? (
        <div
          className={`music-seek${dragging ? ' dragging' : ''}`}
          role="slider"
          tabIndex={0}
          aria-label={label}
          aria-valuemin={0}
          aria-valuemax={Math.floor(total)}
          aria-valuenow={Math.floor(done)}
          aria-valuetext={`${formatClock(done)} / ${formatClock(total)}`}
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={() => { setDragging(false); setChosen(null); }}
          onKeyDown={key}
        >
          <div className="music-bar" ref={barRef}>
            <i style={{ width: `${pct}%` }} />
          </div>
        </div>
      ) : (
        <div className="music-bar" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={total} aria-valuenow={done}>
          <i style={{ width: `${pct}%` }} />
        </div>
      )}
      <div className="music-times tnum">
        <span>{formatClock(done)}</span>
        <span>{formatClock(total)}</span>
      </div>
    </div>
  );
}
