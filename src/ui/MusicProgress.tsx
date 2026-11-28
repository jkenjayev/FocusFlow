import { formatClock } from '../core/format';
import { translate, type Lang } from '../i18n';

/**
 * How far the video has played: a thin bar that extends as it plays, with "elapsed / length" under it.
 * A live stream has no length, so it shows "Live" instead. Nothing is shown before the first report.
 */
export function MusicProgress({ position, duration, lang = 'en' }: { position?: number | null; duration?: number | null; lang?: Lang }) {
  const hasLength = typeof duration === 'number' && duration > 0;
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
  const done = Math.min(total, Math.max(0, position ?? 0));
  const pct = Math.round((done / total) * 1000) / 10;
  return (
    <div className="music-progress">
      <div className="music-bar" role="progressbar" aria-label={translate(lang, 'windows.music.progress')} aria-valuemin={0} aria-valuemax={total} aria-valuenow={done}>
        <i style={{ width: `${pct}%` }} />
      </div>
      <div className="music-times tnum">
        <span>{formatClock(done)}</span>
        <span>{formatClock(total)}</span>
      </div>
    </div>
  );
}
