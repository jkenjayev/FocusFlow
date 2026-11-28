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
export function musicLabel(state: 'loading' | 'playing' | 'paused', lang: Lang = 'en'): string {
  return translate(lang, `windows.music.${state}`);
}
