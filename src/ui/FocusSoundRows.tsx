import { useEffect, useState } from 'react';
import { parseYouTubeLink } from '../core/youtube';
import type { PlayerStatus } from '../platform/ports';
import { IconVolume } from './Icons';
import { SettingRow, Toggle } from './components';
import { useApp, useController } from './context';

type ShortcutCheck = { on: boolean; off: boolean } | { error: string } | null;

/** The focus soundscape: a YouTube link and/or macOS Background Sounds (Hearing). */
export function FocusSoundRows() {
  return (
    <>
      <FocusMusicRows />
      <BackgroundSoundsRows />
    </>
  );
}

function statusChip(music: PlayerStatus | null) {
  if (!music) return null;
  if (music.state === 'playing') return <span className="chip ok">Playing</span>;
  if (music.state === 'paused') return <span className="chip">Paused</span>;
  if (music.state === 'loading') return <span className="chip warn">Loading…</span>;
  return <span className="chip err" role="alert">{music.message ?? 'Could not play this link'}</span>;
}

function FocusMusicRows() {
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
      <SettingRow name="Focus music (YouTube)" desc="Plays a YouTube video or playlist in the background while you focus, and pauses it for breaks. It continues where it stopped. Turns the Mac-wide mute off, because that would silence it.">
        <Toggle label="Focus music" checked={s.focusMusicEnabled} onChange={(v) => set({ focusMusicEnabled: v })} />
      </SettingRow>
      {s.focusMusicEnabled && (
        <div className="banner" style={{ margin: '2px 0 12px', display: 'grid', gap: 10 }}>
          <label className="field">
            YouTube link
            <input
              className="input"
              type="url"
              inputMode="url"
              spellCheck={false}
              placeholder="https://www.youtube.com/watch?v=…  or a playlist link"
              aria-invalid={!valid}
              value={link}
              maxLength={300}
              onChange={(e) => setLink(e.target.value)}
              onBlur={commit}
            />
          </label>
          {!valid && <span className="chip err" role="alert">That is not a YouTube video or playlist link.</span>}
          <div className="row">
            <IconVolume style={{ color: 'var(--text-3)' }} />
            <input type="range" min={0} max={100} step={5} aria-label="Music volume" value={s.focusMusicVolume} onChange={(e) => set({ focusMusicVolume: Number(e.target.value) })} />
            <span className="muted tnum small">{s.focusMusicVolume}%</span>
          </div>
          <div className="row">
            {testing ? (
              <button className="btn sm" onClick={() => void c.stopMusicTest()}>Stop</button>
            ) : (
              <button className="btn sm" disabled={!valid || link.trim() === ''} onClick={() => { commit(); void c.testMusic(); }}>Try it now</button>
            )}
            {statusChip(music)}
          </div>
          <span className="muted small">Some videos block playback outside YouTube, and YouTube may show ads. Pick another link if one does not play.</span>
        </div>
      )}
    </>
  );
}

function BackgroundSoundsRows() {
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
      <SettingRow name="Background Sounds (macOS Hearing)" desc="Turns on the Mac's own Background Sounds (rain, ocean, white noise…) while you focus and off for breaks. Uses two Shortcuts you create once.">
        <Toggle label="Background Sounds" checked={s.bgSoundsDuringFocus} onChange={(v) => set({ bgSoundsDuringFocus: v })} />
      </SettingRow>
      {s.bgSoundsDuringFocus && (
        <div className="banner" style={{ margin: '2px 0 12px', display: 'grid', gap: 10 }}>
          <div>
            <b>One-time setup (macOS has no public switch for Background Sounds):</b>
            <ol className="steps" style={{ marginTop: 6 }}>
              <li>Open <b>Shortcuts</b> → new shortcut → action <b>Set Background Sounds</b> → <i>Turn Background Sounds On</i> (choose the sound you like). Name it as below.</li>
              <li>Make a second shortcut with <b>Turn Background Sounds Off</b>.</li>
              <li>Pick the sound itself in <b>System Settings → Accessibility → Audio → Background Sounds</b>.</li>
            </ol>
          </div>
          <div className="grid cols-2">
            <label className="field">“On” shortcut name<input className="input" value={s.bgSoundsShortcutOn} onChange={(e) => set({ bgSoundsShortcutOn: e.target.value })} /></label>
            <label className="field">“Off” shortcut name<input className="input" value={s.bgSoundsShortcutOff} onChange={(e) => set({ bgSoundsShortcutOff: e.target.value })} /></label>
          </div>
          <div className="row">
            <button className="btn sm" onClick={() => void run()}>Check my shortcuts</button>
            {check && ('error' in check
              ? <span className="chip err">{check.error}</span>
              : <><span className={`chip ${check.on ? 'ok' : 'err'}`}>On: {check.on ? 'found' : 'missing'}</span><span className={`chip ${check.off ? 'ok' : 'err'}`}>Off: {check.off ? 'found' : 'missing'}</span></>)}
          </div>
        </div>
      )}
    </>
  );
}
