import { translate, type Lang } from '../i18n';

/**
 * The little "music is playing" bars. They dance while `active` and settle to a low, even line when
 * not. Purely decorative (hidden from screen readers); the label next to it says what is happening.
 * Reduced-motion users get static bars.
 */
export function Equalizer({ active, bars = 4 }: { active: boolean; bars?: number }) {
  return (
    <span className={`eq${active ? ' on' : ''}`} data-active={active} aria-hidden="true">
      {Array.from({ length: bars }, (_, i) => (
        <i key={i} style={{ animationDelay: `${(i * 0.17).toFixed(2)}s`, animationDuration: `${(0.85 + (i % 3) * 0.22).toFixed(2)}s` }} />
      ))}
    </span>
  );
}

/** "Now playing" / "Paused" / "Loading…" in the window's language (English by default). */
export function musicLabel(state: 'loading' | 'playing' | 'paused', lang: Lang = 'en', silent = false, ad = false): string {
  // An ad is showing before the music: say so instead of "Loading…" / "Now playing".
  if (ad) return translate(lang, 'windows.music.ad');
  // "Playing" while YouTube keeps muting the sound would be a lie: say the sound is off.
  return translate(lang, silent && state === 'playing' ? 'windows.music.muted' : `windows.music.${state}`);
}

/** The bars dance only while sound is really coming out. */
export function soundIsPlaying(music: { state: string; silent?: boolean }): boolean {
  return music.state === 'playing' && music.silent !== true;
}
