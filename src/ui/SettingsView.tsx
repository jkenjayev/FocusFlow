import { useEffect, useState } from 'react';
import { cycleSummary, relativeTime } from '../core/cycle';
import { formatMinutes } from '../core/format';
import { LIMITS, SYNC_INTERVAL_CHOICES } from '../core/settings';
import { SIGNAL_SOUNDS, type IslandMode, type SignalSoundId, type ThemeId } from '../core/types';
import type { IslandStatus } from '../platform/ports';
import { Stepper, SettingRow, Toggle } from './components';
import { IconCloud, IconExternal, IconVolume } from './Icons';
import { CalendarRows } from './CalendarRows';
import { FocusSoundRows } from './FocusSoundRows';
import { NotionForm } from './NotionForm';
import { useApp, useController } from './context';

export function SettingsView() {
  const c = useController();
  const s = useApp((x) => x.settings);
  const profile = useApp((x) => x.profile);
  const sync = useApp((x) => x.sync);
  const platform = useApp((x) => x.platform);
  const island = useApp((x) => x.island);
  const f = useApp((x) => x.features);
  const set = (patch: Parameters<typeof c.updateSettings>[0]) => void c.updateSettings(patch);
  const summary = cycleSummary(s);
  const connected = Boolean(profile?.notionPageId);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(profile?.title ?? '');
  useEffect(() => setName(profile?.title ?? ''), [profile?.title]);

  return (
    <div className="page">
      <div className="page-head">
        <div><h1>Settings</h1><p className="sub">Everything about your rhythm is yours to change.</p></div>
      </div>

      <section className="card" aria-labelledby="h-rhythm">
        <div className="card-title"><h2 id="h-rhythm">Rhythm</h2><span className="chip focus tnum">{summary.focusSessions}× focus · {summary.shortBreaks}× short · {summary.longBreaks}× long = {formatMinutes(summary.totalMinutes)}</span></div>
        <SettingRow name="Focus length" desc="How long one focus block lasts."><Stepper label="Focus minutes" unit="min" value={s.focusMinutes} {...LIMITS.focusMinutes} step={5} onChange={(v) => set({ focusMinutes: v })} /></SettingRow>
        <SettingRow name="Short break" desc="Taken after every focus block except the last one in a cycle."><Stepper label="Short break minutes" unit="min" value={s.shortBreakMinutes} {...LIMITS.shortBreakMinutes} onChange={(v) => set({ shortBreakMinutes: v })} /></SettingRow>
        <SettingRow name="Long break" desc="Taken after the last focus block of a cycle."><Stepper label="Long break minutes" unit="min" value={s.longBreakMinutes} {...LIMITS.longBreakMinutes} step={5} onChange={(v) => set({ longBreakMinutes: v })} /></SettingRow>
        <SettingRow name="Focus blocks per cycle" desc={`A long break follows every ${s.focusSessionsBeforeLongBreak} focus blocks.`}><Stepper label="Focus blocks per cycle" value={s.focusSessionsBeforeLongBreak} {...LIMITS.focusSessionsBeforeLongBreak} onChange={(v) => set({ focusSessionsBeforeLongBreak: v })} /></SettingRow>
        <SettingRow name="Daily goal" desc="Completed focus blocks you aim for each day."><Stepper label="Daily goal" unit="blocks" value={s.dailyGoalSessions} {...LIMITS.dailyGoalSessions} onChange={(v) => set({ dailyGoalSessions: v })} /></SettingRow>
        <SettingRow name="Start breaks automatically"><Toggle label="Start breaks automatically" checked={s.autoStartBreaks} onChange={(v) => set({ autoStartBreaks: v })} /></SettingRow>
        <SettingRow name="Start focus automatically" desc="Off keeps you in control after each break."><Toggle label="Start focus automatically" checked={s.autoStartFocus} onChange={(v) => set({ autoStartFocus: v })} /></SettingRow>
      </section>

      {f.focusControl && <FocusControlCard />}

      <section className="card" aria-labelledby="h-breaks">
        <div className="card-title"><h2 id="h-breaks">Breaks</h2><span className={`chip ${s.breakMode === 'firm' ? 'ok' : 'warn'}`}>{s.breakMode === 'firm' ? 'Firm: cannot skip' : 'Flexible: can skip'}</span></div>
        <SettingRow name="Break mode" desc={s.breakMode === 'firm' ? 'Firm: the skip button is hidden everywhere (window, break screen, menu bar, notch island, popover). Pause, reset and redo are blocked too. Closing the app is the only way out.' : 'Flexible: you may skip a break. Every skipped break is counted and highlighted in your dashboard, because skipping affects your health.'}>
          <div className="seg" role="group" aria-label="Break mode">
            <button aria-pressed={s.breakMode === 'flexible'} onClick={() => set({ breakMode: 'flexible' })}>Flexible</button>
            <button aria-pressed={s.breakMode === 'firm'} onClick={() => set({ breakMode: 'firm' })}>Firm</button>
          </div>
        </SettingRow>
        {f.desktopShell && (
          <SettingRow name="Full-screen break overlay" desc="Covers every screen, including external monitors, with a countdown and a tip. A monitor plugged in during a break is covered too."><Toggle label="Break overlay" checked={s.breakOverlayEnabled} onChange={(v) => set({ breakOverlayEnabled: v })} /></SettingRow>
        )}
        <SettingRow name="Quote after a break" desc={f.desktopShell ? 'A motivational quote when a break ends. Card: on the Focus screen and in the menu-bar popover. Full screen: also covers every display and stays until you press Start focus.' : 'A motivational quote card when a break ends, with a Like button.'}>
          <div className="seg" role="group" aria-label="Quote after a break">
            <button aria-pressed={s.quotesAfterBreak === 'off'} onClick={() => set({ quotesAfterBreak: 'off' })}>Off</button>
            <button aria-pressed={s.quotesAfterBreak === 'card'} onClick={() => set({ quotesAfterBreak: 'card' })}>Card</button>
            {f.desktopShell && <button aria-pressed={s.quotesAfterBreak === 'screen'} onClick={() => set({ quotesAfterBreak: 'screen' })}>Full screen</button>}
          </div>
        </SettingRow>
        {f.desktopShell && (
          <>
            <SettingRow name="Menu-bar click" desc={s.menuBarClick === 'popover' ? 'One finger (click or tap) opens the screen and resumes a paused timer. Right-click or a two-finger tap shows the classic menu.' : 'One finger starts, resumes or pauses the timer. Two fingers (trackpad two-finger tap or click, or Ctrl-click) open the screen.'}>
              <div className="seg" role="group" aria-label="Menu-bar click">
                <button aria-pressed={s.menuBarClick === 'popover'} onClick={() => set({ menuBarClick: 'popover' })}>1 finger opens</button>
                <button aria-pressed={s.menuBarClick === 'quick'} onClick={() => set({ menuBarClick: 'quick' })}>1 finger toggles</button>
              </div>
            </SettingRow>
            <SettingRow name="Timer in the menu bar"><Toggle label="Menu bar timer" checked={s.showTimerInMenuBar} onChange={(v) => set({ showTimerInMenuBar: v })} /></SettingRow>
            <SettingRow name="Show in the Dock" desc="Off (default): FocusFlow lives in the menu bar and runs in the background with no Dock icon. Click the menu-bar timer to open it; closing the window keeps it running. Quit from the popover menu."><Toggle label="Show in the Dock" checked={s.showInDock} onChange={(v) => set({ showInDock: v })} /></SettingRow>
            <SettingRow name="Notch island" desc={islandHelp(s.islandMode, island)}>
              <div className="seg" role="group" aria-label="Notch island">
                <button aria-pressed={s.islandMode === 'off'} onClick={() => set({ islandMode: 'off' })}>Off</button>
                <button aria-pressed={s.islandMode === 'notch'} onClick={() => set({ islandMode: 'notch' })}>Notch Macs</button>
                <button aria-pressed={s.islandMode === 'always'} onClick={() => set({ islandMode: 'always' })}>Always</button>
              </div>
            </SettingRow>
          </>
        )}
      </section>

      <section className="card" aria-labelledby="h-signals">
        <div className="card-title"><h2 id="h-signals">Signals</h2>{(!s.soundEnabled || s.signalVolume === 0) && <span className="chip warn">Silent</span>}</div>
        <SettingRow name="Play signals" desc="A sound when focus time is up and another when break time is up. You hear them through your Mac's speakers, so the system volume must be above 0."><Toggle label="Play signals" checked={s.soundEnabled} onChange={(v) => set({ soundEnabled: v })} /></SettingRow>
        <SettingRow name="Signal volume" desc={s.signalVolume === 0 ? 'Volume 0 means no sound at all.' : `${s.signalVolume}% of the system volume.`}>
          <div className="row"><IconVolume style={{ color: 'var(--text-3)' }} /><input type="range" min={0} max={100} step={5} aria-label="Signal volume" value={s.signalVolume} onChange={(e) => set({ signalVolume: Number(e.target.value) })} /></div>
        </SettingRow>
        <SettingRow name="Focus time is up" desc="Plays when a focus block ends and a break begins.">
          <div className="row"><select className="input" style={{ width: 150 }} aria-label="Focus end sound" value={s.focusEndSound} onChange={(e) => set({ focusEndSound: e.target.value as SignalSoundId })}>{SIGNAL_SOUNDS.map((x) => <option key={x} value={x}>{x === 'none' ? 'None' : x}</option>)}</select><button className="btn sm" onClick={() => void c.testSignal('focusEnd')}>Test</button></div>
        </SettingRow>
        <SettingRow name="Break time is up" desc="Plays when a break ends and focus is next. Pick a different sound so you can tell them apart without looking.">
          <div className="row"><select className="input" style={{ width: 150 }} aria-label="Break end sound" value={s.breakEndSound} onChange={(e) => set({ breakEndSound: e.target.value as SignalSoundId })}>{SIGNAL_SOUNDS.map((x) => <option key={x} value={x}>{x === 'none' ? 'None' : x}</option>)}</select><button className="btn sm" onClick={() => void c.testSignal('breakEnd')}>Test</button></div>
        </SettingRow>
        {s.focusEndSound === s.breakEndSound && s.focusEndSound !== 'none' && <div className="banner" style={{ margin: '4px 0' }}>Both signals use the same sound. Choose different ones to tell focus-end from break-end by ear.</div>}
        <SettingRow name="Spoken announcement" desc="Also says it out loud, e.g. “Focus complete. Time for a short break.”"><Toggle label="Spoken announcement" checked={s.voiceAnnouncements} onChange={(v) => set({ voiceAnnouncements: v })} /></SettingRow>
      </section>

      <section className="card" aria-labelledby="h-look">
        <div className="card-title"><h2 id="h-look">Appearance</h2></div>
        <SettingRow name="Mode" desc="Follow the Mac, or force light or dark.">
          <div className="seg" role="group" aria-label="Appearance">
            {(['system', 'light', 'dark'] as const).map((m) => <button key={m} aria-pressed={s.appearance === m} onClick={() => set({ appearance: m })}>{m === 'system' ? 'System' : m === 'light' ? 'Light' : 'Dark'}</button>)}
          </div>
        </SettingRow>
        <div className="themes" role="group" aria-label="Theme">
          {THEME_INFO.map((t) => (
            <button key={t.id} className="theme-card" aria-pressed={s.theme === t.id} onClick={() => set({ theme: t.id })}>
              <div className="swatches" aria-hidden="true">{t.colors.map((col) => <i key={col} style={{ background: col }} />)}</div>
              <b>{t.name}{s.theme === t.id && <span className="chip focus">Active</span>}</b>
              <span className="muted small">{t.note}</span>
            </button>
          ))}
        </div>
      </section>

      <section className="card" aria-labelledby="h-notion">
        <div className="card-title"><h2 id="h-notion">Notion & sync</h2>
          {connected ? <span className={`chip ${sync.status === 'error' ? 'err' : sync.status === 'syncing' ? 'warn' : 'ok'}`}><IconCloud width={14} height={14} />{sync.status === 'syncing' ? 'Syncing…' : sync.status === 'error' ? 'Needs attention' : 'Connected'}</span> : <span className="chip">Offline mode</span>}
        </div>

        <SettingRow name="Profile name" desc="Shown in greetings. Also used to name the settings row in Notion.">
          <input className="input" style={{ width: 220 }} aria-label="Profile name" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} onBlur={() => void c.renameProfile(name)} />
        </SettingRow>

        {connected && !editing ? (
          <>
            <SettingRow name="Notion page" desc={platform === 'tauri' ? 'Sessions and shared settings are stored in two databases inside this page.' : 'Open the desktop app to sync.'}>
              <button className="btn sm" onClick={c.openNotionPage}><IconExternal width={15} height={15} /> Open in Notion</button>
            </SettingRow>
            <SettingRow name="Last synced" desc={sync.pending > 0 ? `${sync.pending} change${sync.pending === 1 ? '' : 's'} waiting to upload` : 'Everything is up to date'}>
              <div className="row"><span className="muted tnum">{relativeTime(sync.lastSyncAt, Date.now())}</span><button className="btn sm" disabled={sync.status === 'syncing'} onClick={() => void c.syncNow()}>Sync now</button></div>
            </SettingRow>
            {sync.message && <div className="banner err" role="alert" style={{ margin: '4px 0 10px' }}>{sync.message}</div>}
            <SettingRow name="Sync after every session" desc="Upload right after each finished block (when online)."><Toggle label="Sync after every session" checked={s.syncOnChange} onChange={(v) => set({ syncOnChange: v })} /></SettingRow>
            <SettingRow name="Background sync" desc="Also check Notion on a schedule, for data from your other devices.">
              <select className="input" style={{ width: 200 }} aria-label="Background sync" value={s.syncIntervalMinutes} onChange={(e) => set({ syncIntervalMinutes: Number(e.target.value) })}>
                {SYNC_INTERVAL_CHOICES.map((o) => <option key={o.minutes} value={o.minutes}>{o.label}</option>)}
              </select>
            </SettingRow>
            <div className="row" style={{ paddingTop: 12, gap: 10 }}>
              <button className="btn sm" onClick={() => setEditing(true)}>Change page or token</button>
              <button className="btn sm danger" onClick={() => void c.disconnectNotion()}>Disconnect</button>
            </div>
          </>
        ) : (
          <div style={{ paddingTop: 8 }}><NotionForm onConnected={() => setEditing(false)} compact={connected} /></div>
        )}
      </section>

      {f.obsidian && <ObsidianCard />}

      <p className="muted small" style={{ textAlign: 'center' }}>FocusFlow 0.1 · {platform === 'tauri' ? 'Desktop' : 'Browser preview'} · Device {profile?.deviceId.slice(0, 8) ?? '—'}</p>
    </div>
  );
}

function ObsidianCard() {
  const c = useController();
  const s = useApp((x) => x.settings);
  const ob = useApp((x) => x.obsidian);
  const set = (patch: Parameters<typeof c.updateSettings>[0]) => void c.updateSettings(patch);
  const [folder, setFolder] = useState(s.obsidianFolder);
  const [pickError, setPickError] = useState<string | null>(null);
  useEffect(() => setFolder(s.obsidianFolder), [s.obsidianFolder]);
  const hasVault = s.obsidianVaultPath !== '';
  const active = s.obsidianEnabled && hasVault;

  return (
    <section className="card" aria-labelledby="h-obsidian">
      <div className="card-title">
        <h2 id="h-obsidian">Obsidian</h2>
        {active ? <span className={`chip ${ob.status === 'error' ? 'err' : ob.status === 'syncing' ? 'warn' : 'ok'}`}>{ob.status === 'syncing' ? 'Syncing…' : ob.status === 'error' ? 'Needs attention' : 'Syncing with vault'}</span> : <span className="chip">Off</span>}
      </div>
      <p className="muted small" style={{ marginTop: 0 }}>
        Each session becomes a small Markdown note in your vault (properties for goal, type, time, minutes; Dataview-friendly), plus a daily summary and a liked-quotes note. It works together with Notion, or on its own. Edit a goal or add <code>deleted: true</code> in a note and FocusFlow picks it up. To use the same vault on several devices, let Obsidian Sync, iCloud or Git carry the folder.
      </p>
      <SettingRow name="Vault folder" desc={hasVault ? s.obsidianVaultPath : 'Pick the folder of your Obsidian vault.'}>
        <button className="btn sm" onClick={() => void c.chooseVault().then((r) => setPickError(r.ok ? null : r.message))}>{hasVault ? 'Change…' : 'Choose folder…'}</button>
      </SettingRow>
      {pickError && <div className="banner" style={{ margin: '4px 0' }}>{pickError}</div>}
      <SettingRow name="Sync with Obsidian" desc={hasVault ? 'Turn off to stop writing to the vault. Existing notes are never deleted.' : 'Choose a vault first.'}>
        <Toggle label="Sync with Obsidian" checked={s.obsidianEnabled && hasVault} onChange={(v) => hasVault && set({ obsidianEnabled: v })} />
      </SettingRow>
      <SettingRow name="Folder inside the vault" desc="FocusFlow only writes inside this folder.">
        <input className="input" style={{ width: 220 }} aria-label="Folder inside the vault" value={folder} maxLength={60} onChange={(e) => setFolder(e.target.value)} onBlur={() => set({ obsidianFolder: folder })} />
      </SettingRow>
      {active && (
        <>
          <SettingRow name="Last synced" desc={ob.pending > 0 ? `${ob.pending} note${ob.pending === 1 ? '' : 's'} waiting to be written` : 'The vault is up to date'}>
            <div className="row"><span className="muted tnum">{relativeTime(ob.lastSyncAt, Date.now())}</span><button className="btn sm" disabled={ob.status === 'syncing'} onClick={() => void c.syncObsidian()}>Sync now</button></div>
          </SettingRow>
          {ob.message && <div className="banner err" role="alert" style={{ margin: '4px 0' }}>{ob.message}</div>}
        </>
      )}
    </section>
  );
}

function FocusControlCard() {
  const c = useController();
  const s = useApp((x) => x.settings);
  const platform = useApp((x) => x.platform);
  const set = (patch: Parameters<typeof c.updateSettings>[0]) => void c.updateSettings(patch);
  const [running, setRunning] = useState<string[] | null>(null);
  const [pick, setPick] = useState('');
  const [manual, setManual] = useState('');
  const [shortcuts, setShortcuts] = useState<{ on: boolean; off: boolean } | { error: string } | null>(null);

  const addApp = (name: string) => {
    const n = name.trim();
    if (n && !s.blockedApps.includes(n)) set({ blockedApps: [...s.blockedApps, n] });
    setManual('');
    setPick('');
  };

  const check = async () => {
    try {
      const list = await c.listShortcuts();
      setShortcuts({ on: list.includes(s.dndShortcutOn), off: list.includes(s.dndShortcutOff) });
    } catch (e) {
      setShortcuts({ error: e instanceof Error ? e.message : String(e) });
    }
  };

  return (
    <section className="card" aria-labelledby="h-focus">
      <div className="card-title"><h2 id="h-focus">Focus protection</h2><span className="chip">{platform === 'tauri' ? 'macOS' : 'Preview only'}</span></div>

      <SettingRow name="Do Not Disturb while focusing" desc="Silences notifications from every app. Uses two Shortcuts you create once (see below).">
        <Toggle label="Do Not Disturb while focusing" checked={s.dndDuringFocus} onChange={(v) => set({ dndDuringFocus: v })} />
      </SettingRow>
      {s.dndDuringFocus && (
        <div className="banner" style={{ margin: '2px 0 12px', display: 'grid' }}>
          <div>
            <b>One-time setup (macOS has no public switch for Focus):</b>
            <ol className="steps" style={{ marginTop: 6 }}>
              <li>Open the <b>Shortcuts</b> app → new shortcut → action <b>Set Focus</b> → <i>Turn Do Not Disturb On</i>. Name it exactly as below.</li>
              <li>Make a second shortcut with <b>Turn Do Not Disturb Off</b>.</li>
            </ol>
          </div>
          <div className="grid cols-2">
            <label className="field">“On” shortcut name<input className="input" value={s.dndShortcutOn} onChange={(e) => set({ dndShortcutOn: e.target.value })} /></label>
            <label className="field">“Off” shortcut name<input className="input" value={s.dndShortcutOff} onChange={(e) => set({ dndShortcutOff: e.target.value })} /></label>
          </div>
          <div className="row"><button className="btn sm" onClick={check}>Check my shortcuts</button>
            {shortcuts && ('error' in shortcuts ? <span className="chip err">{shortcuts.error}</span> : <><span className={`chip ${shortcuts.on ? 'ok' : 'err'}`}>On: {shortcuts.on ? 'found' : 'missing'}</span><span className={`chip ${shortcuts.off ? 'ok' : 'err'}`}>Off: {shortcuts.off ? 'found' : 'missing'}</span></>)}
          </div>
        </div>
      )}

      <SettingRow name="Pause music" desc="Pauses Music and Spotify when a focus block starts."><Toggle label="Pause music" checked={s.pauseMusicDuringFocus} onChange={(v) => set({ pauseMusicDuringFocus: v })} /></SettingRow>
      <SettingRow name="Mute all sound" desc="Mutes the Mac during focus and restores it afterwards. Sound you muted yourself stays muted."><Toggle label="Mute all sound" checked={s.muteAudioDuringFocus} onChange={(v) => set({ muteAudioDuringFocus: v })} /></SettingRow>
      <FocusSoundRows />
      <CalendarRows />

      <SettingRow name="Distracting apps" desc="Hidden (or quit) when a focus block starts, and kept hidden while it runs.">
        <div className="seg" role="group" aria-label="Blocked apps action">
          <button aria-pressed={s.blockedAppsAction === 'hide'} onClick={() => set({ blockedAppsAction: 'hide' })}>Hide</button>
          <button aria-pressed={s.blockedAppsAction === 'quit'} onClick={() => set({ blockedAppsAction: 'quit' })}>Quit</button>
        </div>
      </SettingRow>
      <div style={{ display: 'grid', gap: 10, paddingBottom: 4 }}>
        <div className="chips">
          {s.blockedApps.length === 0 && <span className="muted small">No apps selected.</span>}
          {s.blockedApps.map((a) => <span className="chip" key={a}>{a}<button aria-label={`Remove ${a}`} onClick={() => set({ blockedApps: s.blockedApps.filter((x) => x !== a) })}>×</button></span>)}
        </div>
        <div className="row">
          {running ? (
            <select className="input" aria-label="Running apps" value={pick} onChange={(e) => { setPick(e.target.value); if (e.target.value) addApp(e.target.value); }}>
              <option value="">Choose a running app…</option>
              {running.filter((a) => !s.blockedApps.includes(a)).map((a) => <option key={a}>{a}</option>)}
            </select>
          ) : <button className="btn sm" onClick={() => void c.listRunningApps().then(setRunning).catch(() => setRunning([]))}>Pick from running apps</button>}
          <input className="input" aria-label="App name" placeholder="or type an app name" value={manual} onChange={(e) => setManual(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && addApp(manual)} />
          <button className="btn sm" disabled={manual.trim() === ''} onClick={() => addApp(manual)}>Add</button>
        </div>
        <span className="muted small">macOS asks once for permission to control other apps. Allow it for FocusFlow in System Settings → Privacy & Security → Automation.</span>
      </div>
    </section>
  );
}

export const THEME_INFO: Array<{ id: ThemeId; name: string; note: string; colors: string[] }> = [
  { id: 'aurora', name: 'Aurora', note: 'Violet focus, teal breaks', colors: ['#7c5cff', '#14b8a6', '#38bdf8', '#ff7a6e'] },
  { id: 'ocean', name: 'Ocean', note: 'Calm blue, clean and cool', colors: ['#0284c7', '#14b8a6', '#6366f1', '#2dd4bf'] },
  { id: 'forest', name: 'Forest', note: 'Natural green, easy on the eyes', colors: ['#15803d', '#ca8a04', '#0e7490', '#a3e635'] },
  { id: 'sunset', name: 'Sunset', note: 'Warm orange, energising', colors: ['#ea580c', '#db2777', '#7c3aed', '#fbbf24'] },
  { id: 'rose', name: 'Rose', note: 'Bold crimson, high contrast', colors: ['#e11d48', '#0d9488', '#4f46e5', '#fb923c'] },
  { id: 'graphite', name: 'Graphite', note: 'Neutral slate, minimal and serious', colors: ['#475569', '#0f766e', '#1d4ed8', '#94a3b8'] },
];

export function islandHelp(mode: IslandMode, status: IslandStatus): string {
  const base = 'A small pill around the camera notch (M-series MacBooks) with the countdown. Hover it for controls.';
  if (mode === 'off') return `${base} Currently off.`;
  if (status === 'browser') return `${base} Works in the desktop app.`;
  if (status === 'unavailable') return `${base} No notch display found on this Mac: choose “Always” to show it as a floating pill instead.`;
  if (status === 'notch') return `${base} Showing on your notch display.`;
  if (status === 'float') return `${base} Showing as a floating pill under the menu bar.`;
  return base;
}
