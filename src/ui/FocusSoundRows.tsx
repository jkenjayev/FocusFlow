import { useEffect, useState } from 'react';
import { parseYouTubeLink } from '../core/youtube';
import type { TFunction } from '../i18n';
import type { PlayerStatus } from '../platform/ports';
import { IconVolume } from './Icons';
import { SettingRow, Toggle } from './components';
import { useApp, useController } from './context';
import { useT } from './useT';

type ShortcutCheck = { on: boolean; off: boolean } | { error: string } | null;

/**
 * Renders a translated text that carries a little inline markup: <b>, <i> and <code>.
 * The tags are part of the message, so each language can bold the right words.
 */
export function Rich({ text }: { text: string }) {
  const parts = text.split(/(<b>.*?<\/b>|<i>.*?<\/i>|<code>.*?<\/code>)/g);
  return (
    <>
      {parts.map((part, i) => {
        if (part.startsWith('<b>')) return <b key={i}>{part.slice(3, -4)}</b>;
        if (part.startsWith('<i>')) return <i key={i}>{part.slice(3, -4)}</i>;
        if (part.startsWith('<code>')) return <code key={i}>{part.slice(6, -7)}</code>;
        return part;
      })}
    </>
  );
}

/** The focus soundscape: a YouTube link and/or macOS Background Sounds (Hearing). */
export function FocusSoundRows() {
  return (
    <>
      <FocusMusicRows />
      <BackgroundSoundsRows />
    </>
  );
}

function statusChip(music: PlayerStatus | null, t: TFunction) {
  if (!music) return null;
  if (music.state === 'playing') return <span className="chip ok">{t('settings.music.playing')}</span>;
  if (music.state === 'paused') return <span className="chip">{t('settings.music.paused')}</span>;
  if (music.state === 'loading') return <span className="chip warn">{t('settings.music.loading')}</span>;
  return <span className="chip err" role="alert">{music.message ?? t('settings.music.failed')}</span>;
}

function FocusMusicRows() {
  const t = useT();
  const c = useController();
  const s = useApp((x) => x.settings);
  const music = useApp((x) => x.music);
  const set = (patch: Parameters<typeof c.updateSettings>[0]) => void c.updateSettings(patch);
  // Edited locally and saved when the field loses focus, so typing never restarts the player.
  const [link, setLink] = useState(s.focusMusicUrl);
  useEffect(() => setLink(s.focusMusicUrl), [s.focusMusicUrl]);
  const valid = link.trim() === '' || parseYouTubeLink(link) !== null;
  const commit = () => {
    const v = link.trim();
    if (v !== s.focusMusicUrl) set({ focusMusicUrl: v });
  };
  const testing = music !== null;

  return (
    <>
      <SettingRow name={t('settings.music.name')} desc={t('settings.music.desc')}>
        <Toggle label={t('settings.music.label')} checked={s.focusMusicEnabled} onChange={(v) => set({ focusMusicEnabled: v })} />
      </SettingRow>
      {s.focusMusicEnabled && (
        <div className="banner" style={{ margin: '2px 0 12px', display: 'grid', gap: 10 }}>
          <label className="field">
            {t('settings.music.link')}
            <input
              className="input"
              type="url"
              inputMode="url"
              spellCheck={false}
              placeholder={t('settings.music.placeholder')}
              aria-invalid={!valid}
              value={link}
              maxLength={300}
              onChange={(e) => setLink(e.target.value)}
              onBlur={commit}
            />
          </label>
          {!valid && <span className="chip err" role="alert">{t('settings.music.invalid')}</span>}
          <div className="row">
            <IconVolume style={{ color: 'var(--text-3)' }} />
            <input type="range" min={0} max={100} step={5} aria-label={t('settings.music.volume')} value={s.focusMusicVolume} onChange={(e) => set({ focusMusicVolume: Number(e.target.value) })} />
            <span className="muted tnum small">{s.focusMusicVolume}%</span>
          </div>
          <div className="row">
            {testing ? (
              <button className="btn sm" onClick={() => void c.stopMusic()}>{t('settings.music.stop')}</button>
            ) : (
              <button className="btn sm" disabled={!valid || link.trim() === ''} onClick={() => { commit(); void c.testMusic(); }}>{t('settings.music.try')}</button>
            )}
            {statusChip(music, t)}
          </div>
          <span className="muted small">{t('settings.music.note')}</span>
        </div>
      )}
    </>
  );
}

function BackgroundSoundsRows() {
  const t = useT();
  const c = useController();
  const s = useApp((x) => x.settings);
  const set = (patch: Parameters<typeof c.updateSettings>[0]) => void c.updateSettings(patch);
  const [check, setCheck] = useState<ShortcutCheck>(null);

  const run = async () => {
    try {
      const list = await c.listShortcuts();
      setCheck({ on: list.includes(s.bgSoundsShortcutOn), off: list.includes(s.bgSoundsShortcutOff) });
    } catch (e) {
      setCheck({ error: e instanceof Error ? e.message : String(e) });
    }
  };

  return (
    <>
      <SettingRow name={t('settings.bgsounds.name')} desc={t('settings.bgsounds.desc')}>
        <Toggle label={t('settings.bgsounds.label')} checked={s.bgSoundsDuringFocus} onChange={(v) => set({ bgSoundsDuringFocus: v })} />
      </SettingRow>
      {s.bgSoundsDuringFocus && (
        <div className="banner" style={{ margin: '2px 0 12px', display: 'grid', gap: 10 }}>
          <div>
            <b>{t('settings.bgsounds.setupTitle')}</b>
            <ol className="steps" style={{ marginTop: 6 }}>
              <li><Rich text={t('settings.bgsounds.step1')} /></li>
              <li><Rich text={t('settings.bgsounds.step2')} /></li>
              <li><Rich text={t('settings.bgsounds.step3')} /></li>
            </ol>
          </div>
          <div className="grid cols-2">
            <label className="field">{t('settings.shortcuts.onName')}<input className="input" value={s.bgSoundsShortcutOn} onChange={(e) => set({ bgSoundsShortcutOn: e.target.value })} /></label>
            <label className="field">{t('settings.shortcuts.offName')}<input className="input" value={s.bgSoundsShortcutOff} onChange={(e) => set({ bgSoundsShortcutOff: e.target.value })} /></label>
          </div>
          <div className="row">
            <button className="btn sm" onClick={() => void run()}>{t('settings.shortcuts.check')}</button>
            {check && ('error' in check
              ? <span className="chip err">{check.error}</span>
              : <><span className={`chip ${check.on ? 'ok' : 'err'}`}>{check.on ? t('settings.shortcuts.onFound') : t('settings.shortcuts.onMissing')}</span><span className={`chip ${check.off ? 'ok' : 'err'}`}>{check.off ? t('settings.shortcuts.offFound') : t('settings.shortcuts.offMissing')}</span></>)}
          </div>
        </div>
      )}
    </>
  );
}
