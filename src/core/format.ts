import { getActiveLanguage, translate, type Lang } from '../i18n';
import '../i18n/messages'; // registers the texts, so the core works on its own (tests, workers)

export function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.ceil(totalSeconds));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

/**
 * A duration for people: "25m", "2h", "1h 40m" in English, "1 ч 40 мин" in Russian, "1 soat 40 daq"
 * in Uzbek. The language defaults to the app's active one; the units come from the messages.
 */
export function formatMinutes(totalMinutes: number, lang: Lang = getActiveLanguage()): string {
  const m = Math.round(totalMinutes);
  if (m < 60) return translate(lang, 'insights.fmt.minutes', { m });
  const h = Math.floor(m / 60);
  const r = m % 60;
  return r === 0 ? translate(lang, 'insights.fmt.hours', { h }) : translate(lang, 'insights.fmt.hoursMinutes', { h, m: r });
}

/** YYYY-MM-DD in the device's local time zone. */
export function localDayKey(epochMs: number): string {
  const d = new Date(epochMs);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}
