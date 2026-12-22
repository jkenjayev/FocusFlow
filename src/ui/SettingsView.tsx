import { useEffect, useState } from 'react';
import { cycleSummary, relativeTime } from '../core/cycle';
import { formatMinutes } from '../core/format';
import { LIMITS, SYNC_INTERVAL_CHOICES } from '../core/settings';
import { SIGNAL_SOUNDS, type IslandMode, type SignalSoundId, type ThemeId } from '../core/types';
import { LANGUAGE_NAMES, LANGS, type LanguageSetting, type TFunction } from '../i18n';
import type { IslandStatus } from '../platform/ports';
import { Stepper, SettingRow, Toggle } from './components';
import { IconCloud, IconExternal, IconVolume } from './Icons';
import { CalendarRows } from './CalendarRows';
import { WidgetRows } from './WidgetRows';
import { FocusSoundRows, Rich } from './FocusSoundRows';
import { NotionForm } from './NotionForm';
import { useApp, useController } from './context';
import { useLang, useT } from './useT';

export function SettingsView() {
  const t = useT();
  const f = useApp((x) => x.features);
  return (
    <div className="page">
      <div className="page-head">
        <div><h1>{t('settings.title')}</h1><p className="sub">{t('settings.subtitle')}</p></div>
      </div>
      <RhythmCard />
      {f.focusControl && <FocusControlCard />}
      <BreaksCard />
      <SignalsCard />
      <LookCard />
      <SyncCard />
      {f.obsidian && <ObsidianCard />}
      <SettingsFooter />
    </div>
  );
}

export function SettingsFooter() {
  const t = useT();
  const platform = useApp((x) => x.platform);
  const profile = useApp((x) => x.profile);
  return (
    <p className="muted small" style={{ textAlign: 'center' }}>{t('settings.footer', { platform: platform === 'tauri' ? t('settings.platform.desktop') : platform === 'android' ? t('settings.platform.android') : platform === 'ios' ? t('settings.platform.ios') : t('settings.platform.browser'), id: profile?.deviceId.slice(0, 8) ?? '—' })}</p>
  );
}

/** How long blocks and breaks are. */
export function RhythmCard() {
  const t = useT();
  const c = useController();
  const s = useApp((x) => x.settings);
  const lang = useLang();
  const summary = cycleSummary(s);
  const set = (patch: Parameters<typeof c.updateSettings>[0]) => void c.updateSettings(patch);
  return (
    <section className="card" aria-labelledby="h-rhythm">
      <div className="card-title"><h2 id="h-rhythm">{t('settings.rhythm.title')}</h2><span className="chip focus tnum">{t('settings.rhythm.summary', { focus: summary.focusSessions, short: summary.shortBreaks, long: summary.longBreaks, total: formatMinutes(summary.totalMinutes, lang) })}</span></div>
      <SettingRow name={t('settings.rhythm.focus.name')} desc={t('settings.rhythm.focus.desc')}><Stepper label={t('settings.rhythm.focus.label')} unit={t('settings.unit.min')} value={s.focusMinutes} {...LIMITS.focusMinutes} step={5} onChange={(v) => set({ focusMinutes: v })} /></SettingRow>
      <SettingRow name={t('phase.shortBreak')} desc={t('settings.rhythm.short.desc')}><Stepper label={t('settings.rhythm.short.label')} unit={t('settings.unit.min')} value={s.shortBreakMinutes} {...LIMITS.shortBreakMinutes} onChange={(v) => set({ shortBreakMinutes: v })} /></SettingRow>
      <SettingRow name={t('phase.longBreak')} desc={t('settings.rhythm.long.desc')}><Stepper label={t('settings.rhythm.long.label')} unit={t('settings.unit.min')} value={s.longBreakMinutes} {...LIMITS.longBreakMinutes} step={5} onChange={(v) => set({ longBreakMinutes: v })} /></SettingRow>
      <SettingRow name={t('settings.rhythm.blocks.name')} desc={t('settings.rhythm.blocks.desc', { n: s.focusSessionsBeforeLongBreak })}><Stepper label={t('settings.rhythm.blocks.name')} value={s.focusSessionsBeforeLongBreak} {...LIMITS.focusSessionsBeforeLongBreak} onChange={(v) => set({ focusSessionsBeforeLongBreak: v })} /></SettingRow>
      <SettingRow name={t('settings.rhythm.daily.name')} desc={t('settings.rhythm.daily.desc')}><Stepper label={t('settings.rhythm.daily.name')} unit={t('settings.unit.blocks')} value={s.dailyGoalSessions} {...LIMITS.dailyGoalSessions} onChange={(v) => set({ dailyGoalSessions: v })} /></SettingRow>
      <SettingRow name={t('settings.rhythm.autoBreaks.name')}><Toggle label={t('settings.rhythm.autoBreaks.name')} checked={s.autoStartBreaks} onChange={(v) => set({ autoStartBreaks: v })} /></SettingRow>
      <SettingRow name={t('settings.rhythm.autoFocus.name')} desc={t('settings.rhythm.autoFocus.desc')}><Toggle label={t('settings.rhythm.autoFocus.name')} checked={s.autoStartFocus} onChange={(v) => set({ autoStartFocus: v })} /></SettingRow>
    </section>
  );
}

/** How strict breaks are and what they show. */
export function BreaksCard() {
  const t = useT();
  const c = useController();
  const s = useApp((x) => x.settings);
  const island = useApp((x) => x.island);
  const f = useApp((x) => x.features);
  const set = (patch: Parameters<typeof c.updateSettings>[0]) => void c.updateSettings(patch);
  return (
    <section className="card" aria-labelledby="h-breaks">
      <div className="card-title"><h2 id="h-breaks">{t('settings.breaks.title')}</h2><span className={`chip ${s.breakMode === 'firm' ? 'ok' : 'warn'}`}>{s.breakMode === 'firm' ? t('settings.breaks.chip.firm') : t('settings.breaks.chip.flexible')}</span></div>
      <SettingRow name={t('settings.breaks.mode.name')} desc={s.breakMode === 'firm' ? t('settings.breaks.mode.firmDesc') : t('settings.breaks.mode.flexibleDesc')}>
        <div className="seg" role="group" aria-label={t('settings.breaks.mode.name')}>
          <button aria-pressed={s.breakMode === 'flexible'} onClick={() => set({ breakMode: 'flexible' })}>{t('settings.breaks.mode.flexible')}</button>
          <button aria-pressed={s.breakMode === 'firm'} onClick={() => set({ breakMode: 'firm' })}>{t('settings.breaks.mode.firm')}</button>
        </div>
      </SettingRow>
      {f.desktopShell && (
        <SettingRow name={t('settings.breaks.overlay.name')} desc={t('settings.breaks.overlay.desc')}><Toggle label={t('settings.breaks.overlay.label')} checked={s.breakOverlayEnabled} onChange={(v) => set({ breakOverlayEnabled: v })} /></SettingRow>
      )}
      {f.mobileLayout && (
        <SettingRow name={t('phone.breaks.name')} desc={t('phone.breaks.desc')}><Toggle label={t('phone.breaks.name')} checked={s.breakOverlayEnabled} onChange={(v) => set({ breakOverlayEnabled: v })} /></SettingRow>
      )}
      <SettingRow name={t('settings.breaks.quote.name')} desc={f.desktopShell ? t('settings.breaks.quote.descDesktop') : t('settings.breaks.quote.descPhone')}>
        <div className="seg" role="group" aria-label={t('settings.breaks.quote.name')}>
          <button aria-pressed={s.quotesAfterBreak === 'off'} onClick={() => set({ quotesAfterBreak: 'off' })}>{t('common.off')}</button>
          <button aria-pressed={s.quotesAfterBreak === 'card'} onClick={() => set({ quotesAfterBreak: 'card' })}>{t('settings.breaks.quote.card')}</button>
          {f.desktopShell && <button aria-pressed={s.quotesAfterBreak === 'screen'} onClick={() => set({ quotesAfterBreak: 'screen' })}>{t('settings.breaks.quote.screen')}</button>}
        </div>
      </SettingRow>
      {f.desktopShell && (
        <>
          <SettingRow name={t('settings.breaks.click.name')} desc={s.menuBarClick === 'popover' ? t('settings.breaks.click.popoverDesc') : t('settings.breaks.click.quickDesc')}>
            <div className="seg" role="group" aria-label={t('settings.breaks.click.name')}>
              <button aria-pressed={s.menuBarClick === 'popover'} onClick={() => set({ menuBarClick: 'popover' })}>{t('settings.breaks.click.opens')}</button>
              <button aria-pressed={s.menuBarClick === 'quick'} onClick={() => set({ menuBarClick: 'quick' })}>{t('settings.breaks.click.toggles')}</button>
            </div>
          </SettingRow>
          <SettingRow name={t('settings.breaks.menuTimer.name')}><Toggle label={t('settings.breaks.menuTimer.label')} checked={s.showTimerInMenuBar} onChange={(v) => set({ showTimerInMenuBar: v })} /></SettingRow>
          <SettingRow name={t('settings.breaks.dock.name')} desc={t('settings.breaks.dock.desc')}><Toggle label={t('settings.breaks.dock.name')} checked={s.showInDock} onChange={(v) => set({ showInDock: v })} /></SettingRow>
          <SettingRow name={t('settings.island.name')} desc={islandHelp(s.islandMode, island, t)}>
            <div className="seg" role="group" aria-label={t('settings.island.name')}>
              <button aria-pressed={s.islandMode === 'off'} onClick={() => set({ islandMode: 'off' })}>{t('common.off')}</button>
              <button aria-pressed={s.islandMode === 'notch'} onClick={() => set({ islandMode: 'notch' })}>{t('settings.island.notchMacs')}</button>
              <button aria-pressed={s.islandMode === 'always'} onClick={() => set({ islandMode: 'always' })}>{t('settings.island.always')}</button>
            </div>
          </SettingRow>
          <SettingRow name={t('settings.island.hideIcon.name')} desc={t('settings.island.hideIcon.desc')}><Toggle label={t('settings.island.hideIcon.name')} checked={s.hideMenuBarIconWithNotch} onChange={(v) => set({ hideMenuBarIconWithNotch: v })} /></SettingRow>
        </>
      )}
    </section>
  );
}

/** Sounds at the end of a phase. */
export function SignalsCard() {
  const t = useT();
  const c = useController();
  const s = useApp((x) => x.settings);
  const set = (patch: Parameters<typeof c.updateSettings>[0]) => void c.updateSettings(patch);
  return (
    <section className="card" aria-labelledby="h-signals">
      <div className="card-title"><h2 id="h-signals">{t('settings.signals.title')}</h2>{(!s.soundEnabled || s.signalVolume === 0) && <span className="chip warn">{t('settings.signals.silent')}</span>}</div>
      <SettingRow name={t('settings.signals.play.name')} desc={t('settings.signals.play.desc')}><Toggle label={t('settings.signals.play.name')} checked={s.soundEnabled} onChange={(v) => set({ soundEnabled: v })} /></SettingRow>
      <SettingRow name={t('settings.signals.volume.name')} desc={s.signalVolume === 0 ? t('settings.signals.volume.zero') : t('settings.signals.volume.percent', { n: s.signalVolume })}>
        <div className="row"><IconVolume style={{ color: 'var(--text-3)' }} /><input type="range" min={0} max={100} step={5} aria-label={t('settings.signals.volume.name')} value={s.signalVolume} onChange={(e) => set({ signalVolume: Number(e.target.value) })} /></div>
      </SettingRow>
      <SettingRow name={t('settings.signals.focusEnd.name')} desc={t('settings.signals.focusEnd.desc')}>
        <div className="row"><select className="input" style={{ width: 150 }} aria-label={t('settings.signals.focusEnd.label')} value={s.focusEndSound} onChange={(e) => set({ focusEndSound: e.target.value as SignalSoundId })}>{SIGNAL_SOUNDS.map((x) => <option key={x} value={x}>{x === 'none' ? t('common.none') : x}</option>)}</select><button className="btn sm" onClick={() => void c.testSignal('focusEnd')}>{t('settings.signals.test')}</button></div>
      </SettingRow>
      <SettingRow name={t('settings.signals.breakEnd.name')} desc={t('settings.signals.breakEnd.desc')}>
        <div className="row"><select className="input" style={{ width: 150 }} aria-label={t('settings.signals.breakEnd.label')} value={s.breakEndSound} onChange={(e) => set({ breakEndSound: e.target.value as SignalSoundId })}>{SIGNAL_SOUNDS.map((x) => <option key={x} value={x}>{x === 'none' ? t('common.none') : x}</option>)}</select><button className="btn sm" onClick={() => void c.testSignal('breakEnd')}>{t('settings.signals.test')}</button></div>
      </SettingRow>
      {s.focusEndSound === s.breakEndSound && s.focusEndSound !== 'none' && <div className="banner" style={{ margin: '4px 0' }}>{t('settings.signals.same')}</div>}
      <SettingRow name={t('settings.signals.spoken.name')} desc={t('settings.signals.spoken.desc')}><Toggle label={t('settings.signals.spoken.name')} checked={s.voiceAnnouncements} onChange={(v) => set({ voiceAnnouncements: v })} /></SettingRow>
    </section>
  );
}

/** Colours, language and widgets. */
export function LookCard() {
  const t = useT();
  const c = useController();
  const s = useApp((x) => x.settings);
  const set = (patch: Parameters<typeof c.updateSettings>[0]) => void c.updateSettings(patch);
  return (
    <section className="card" aria-labelledby="h-look">
      <div className="card-title"><h2 id="h-look">{t('settings.appearance.title')}</h2></div>
      <SettingRow name={t('settings.appearance.mode.name')} desc={t('settings.appearance.mode.desc')}>
        <div className="seg" role="group" aria-label={t('settings.appearance.mode.label')}>
          {(['system', 'light', 'dark'] as const).map((m) => <button key={m} aria-pressed={s.appearance === m} onClick={() => set({ appearance: m })}>{m === 'system' ? t('settings.appearance.system') : m === 'light' ? t('settings.appearance.light') : t('settings.appearance.dark')}</button>)}
        </div>
      </SettingRow>
      <SettingRow name={t('settings.language.name')} desc={t('settings.language.desc')}>
        <div className="seg" role="group" aria-label={t('settings.language.label')}>
          {LANGUAGE_CHOICES.map((choice) => <button key={choice} aria-pressed={s.language === choice} onClick={() => set({ language: choice })}>{choice === 'system' ? t('settings.language.system') : LANGUAGE_NAMES[choice]}</button>)}
        </div>
      </SettingRow>
      <div className="themes" role="group" aria-label={t('settings.theme.label')}>
        {THEME_INFO.map((th) => (
          <button key={th.id} className="theme-card" aria-pressed={s.theme === th.id} onClick={() => set({ theme: th.id })}>
            <div className="swatches" aria-hidden="true">{th.colors.map((col) => <i key={col} style={{ background: col }} />)}</div>
            <b>{t(`settings.theme.${th.id}.name`)}{s.theme === th.id && <span className="chip focus">{t('settings.theme.active')}</span>}</b>
            <span className="muted small">{t(`settings.theme.${th.id}.note`)}</span>
          </button>
        ))}
      </div>
      <WidgetRows />
    </section>
  );
}

/** The profile and the Notion connection. */
export function SyncCard() {
  const t = useT();
  const c = useController();
  const s = useApp((x) => x.settings);
  const profile = useApp((x) => x.profile);
  const sync = useApp((x) => x.sync);
  const platform = useApp((x) => x.platform);
  const connected = Boolean(profile?.notionPageId);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(profile?.title ?? '');
  useEffect(() => setName(profile?.title ?? ''), [profile?.title]);
  const set = (patch: Parameters<typeof c.updateSettings>[0]) => void c.updateSettings(patch);
  return (
    <section className="card" aria-labelledby="h-notion">
      <div className="card-title"><h2 id="h-notion">{t('settings.sync.title')}</h2>
        {connected ? <span className={`chip ${sync.status === 'error' ? 'err' : sync.status === 'syncing' ? 'warn' : 'ok'}`}><IconCloud width={14} height={14} />{sync.status === 'syncing' ? t('settings.sync.syncing') : sync.status === 'error' ? t('settings.sync.attention') : t('settings.sync.connected')}</span> : <span className="chip">{t('settings.sync.offline')}</span>}
      </div>

      <SettingRow name={t('settings.sync.profile.name')} desc={t('settings.sync.profile.desc')}>
        <input className="input" style={{ width: 220 }} aria-label={t('settings.sync.profile.name')} value={name} maxLength={60} onChange={(e) => setName(e.target.value)} onBlur={() => void c.renameProfile(name)} />
      </SettingRow>

      {connected && !editing ? (
        <>
          <SettingRow name={t('settings.sync.page.name')} desc={platform === 'tauri' ? t('settings.sync.page.descDesktop') : t('settings.sync.page.descBrowser')}>
            <button className="btn sm" onClick={c.openNotionPage}><IconExternal width={15} height={15} /> {t('settings.sync.page.open')}</button>
          </SettingRow>
          <SettingRow name={t('settings.sync.last')} desc={sync.pending > 0 ? t('settings.sync.pending', { count: sync.pending }) : t('settings.sync.upToDate')}>
            <div className="row"><span className="muted tnum">{relativeTime(sync.lastSyncAt, Date.now())}</span><button className="btn sm" disabled={sync.status === 'syncing'} onClick={() => void c.syncNow()}>{t('settings.sync.now')}</button></div>
          </SettingRow>
          {sync.message && <div className="banner err" role="alert" style={{ margin: '4px 0 10px' }}>{sync.message}</div>}
          <SettingRow name={t('settings.sync.afterSession.name')} desc={t('settings.sync.afterSession.desc')}><Toggle label={t('settings.sync.afterSession.name')} checked={s.syncOnChange} onChange={(v) => set({ syncOnChange: v })} /></SettingRow>
          <SettingRow name={t('settings.sync.background.name')} desc={t('settings.sync.background.desc')}>
            <select className="input" style={{ width: 200 }} aria-label={t('settings.sync.background.name')} value={s.syncIntervalMinutes} onChange={(e) => set({ syncIntervalMinutes: Number(e.target.value) })}>
              {SYNC_INTERVAL_CHOICES.map((o) => <option key={o.minutes} value={o.minutes}>{SYNC_INTERVAL_KEYS[o.minutes] ? t(SYNC_INTERVAL_KEYS[o.minutes] as string) : o.label}</option>)}
            </select>
          </SettingRow>
          <div className="row" style={{ paddingTop: 12, gap: 10 }}>
            <button className="btn sm" onClick={() => setEditing(true)}>{t('settings.sync.change')}</button>
            <button className="btn sm danger" onClick={() => void c.disconnectNotion()}>{t('settings.sync.disconnect')}</button>
          </div>
        </>
      ) : (
        <div style={{ paddingTop: 8 }}><NotionForm onConnected={() => setEditing(false)} compact={connected} /></div>
      )}
    </section>
  );
}

function ObsidianCard() {
  const t = useT();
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
        <h2 id="h-obsidian">{t('settings.obsidian.title')}</h2>
        {active ? <span className={`chip ${ob.status === 'error' ? 'err' : ob.status === 'syncing' ? 'warn' : 'ok'}`}>{ob.status === 'syncing' ? t('settings.sync.syncing') : ob.status === 'error' ? t('settings.sync.attention') : t('settings.obsidian.active')}</span> : <span className="chip">{t('common.off')}</span>}
      </div>
      <p className="muted small" style={{ marginTop: 0 }}>
        <Rich text={t('settings.obsidian.intro')} />
      </p>
      <SettingRow name={t('settings.obsidian.vault.name')} desc={hasVault ? s.obsidianVaultPath : t('settings.obsidian.vault.descNone')}>
        <button className="btn sm" onClick={() => void c.chooseVault().then((r) => setPickError(r.ok ? null : r.message))}>{hasVault ? t('settings.obsidian.vault.change') : t('settings.obsidian.vault.choose')}</button>
      </SettingRow>
      {pickError && <div className="banner" style={{ margin: '4px 0' }}>{pickError}</div>}
      <SettingRow name={t('settings.obsidian.sync.name')} desc={hasVault ? t('settings.obsidian.sync.descOn') : t('settings.obsidian.sync.descNone')}>
        <Toggle label={t('settings.obsidian.sync.name')} checked={s.obsidianEnabled && hasVault} onChange={(v) => hasVault && set({ obsidianEnabled: v })} />
      </SettingRow>
      <SettingRow name={t('settings.obsidian.folder.name')} desc={t('settings.obsidian.folder.desc')}>
        <input className="input" style={{ width: 220 }} aria-label={t('settings.obsidian.folder.name')} value={folder} maxLength={60} onChange={(e) => setFolder(e.target.value)} onBlur={() => set({ obsidianFolder: folder })} />
      </SettingRow>
      {active && (
        <>
          <SettingRow name={t('settings.sync.last')} desc={ob.pending > 0 ? t('settings.obsidian.pending', { count: ob.pending }) : t('settings.obsidian.upToDate')}>
            <div className="row"><span className="muted tnum">{relativeTime(ob.lastSyncAt, Date.now())}</span><button className="btn sm" disabled={ob.status === 'syncing'} onClick={() => void c.syncObsidian()}>{t('settings.sync.now')}</button></div>
          </SettingRow>
          {ob.message && <div className="banner err" role="alert" style={{ margin: '4px 0' }}>{ob.message}</div>}
        </>
      )}
    </section>
  );
}

function FocusControlCard() {
  const t = useT();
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
      <div className="card-title"><h2 id="h-focus">{t('settings.focus.title')}</h2><span className="chip">{platform === 'tauri' ? 'macOS' : t('settings.focus.previewOnly')}</span></div>

      <SettingRow name={t('settings.focus.dnd.name')} desc={t('settings.focus.dnd.desc')}>
        <Toggle label={t('settings.focus.dnd.name')} checked={s.dndDuringFocus} onChange={(v) => set({ dndDuringFocus: v })} />
      </SettingRow>
      {s.dndDuringFocus && (
        <div className="banner" style={{ margin: '2px 0 12px', display: 'grid' }}>
          <div>
            <b>{t('settings.focus.dnd.setupTitle')}</b>
            <ol className="steps" style={{ marginTop: 6 }}>
              <li><Rich text={t('settings.focus.dnd.step1')} /></li>
              <li><Rich text={t('settings.focus.dnd.step2')} /></li>
            </ol>
          </div>
          <div className="grid cols-2">
            <label className="field">{t('settings.shortcuts.onName')}<input className="input" value={s.dndShortcutOn} onChange={(e) => set({ dndShortcutOn: e.target.value })} /></label>
            <label className="field">{t('settings.shortcuts.offName')}<input className="input" value={s.dndShortcutOff} onChange={(e) => set({ dndShortcutOff: e.target.value })} /></label>
          </div>
          <div className="row"><button className="btn sm" onClick={check}>{t('settings.shortcuts.check')}</button>
            {shortcuts && ('error' in shortcuts ? <span className="chip err">{shortcuts.error}</span> : <><span className={`chip ${shortcuts.on ? 'ok' : 'err'}`}>{shortcuts.on ? t('settings.shortcuts.onFound') : t('settings.shortcuts.onMissing')}</span><span className={`chip ${shortcuts.off ? 'ok' : 'err'}`}>{shortcuts.off ? t('settings.shortcuts.offFound') : t('settings.shortcuts.offMissing')}</span></>)}
          </div>
        </div>
      )}

      <SettingRow name={t('settings.focus.pauseMusic.name')} desc={t('settings.focus.pauseMusic.desc')}><Toggle label={t('settings.focus.pauseMusic.name')} checked={s.pauseMusicDuringFocus} onChange={(v) => set({ pauseMusicDuringFocus: v })} /></SettingRow>
      <SettingRow name={t('settings.focus.muteAll.name')} desc={t('settings.focus.muteAll.desc')}><Toggle label={t('settings.focus.muteAll.name')} checked={s.muteAudioDuringFocus} onChange={(v) => set({ muteAudioDuringFocus: v })} /></SettingRow>
      <FocusSoundRows />
      <CalendarRows />

      <SettingRow name={t('settings.apps.name')} desc={t('settings.apps.desc')}>
        <div className="seg" role="group" aria-label={t('settings.apps.group')}>
          <button aria-pressed={s.blockedAppsAction === 'hide'} onClick={() => set({ blockedAppsAction: 'hide' })}>{t('settings.apps.hide')}</button>
          <button aria-pressed={s.blockedAppsAction === 'quit'} onClick={() => set({ blockedAppsAction: 'quit' })}>{t('settings.apps.quit')}</button>
        </div>
      </SettingRow>
      <div style={{ display: 'grid', gap: 10, paddingBottom: 4 }}>
        <div className="chips">
          {s.blockedApps.length === 0 && <span className="muted small">{t('settings.apps.none')}</span>}
          {s.blockedApps.map((a) => <span className="chip" key={a}>{a}<button aria-label={t('settings.apps.remove', { name: a })} onClick={() => set({ blockedApps: s.blockedApps.filter((x) => x !== a) })}>×</button></span>)}
        </div>
        <div className="row">
          {running ? (
            <select className="input" aria-label={t('settings.apps.running')} value={pick} onChange={(e) => { setPick(e.target.value); if (e.target.value) addApp(e.target.value); }}>
              <option value="">{t('settings.apps.choose')}</option>
              {running.filter((a) => !s.blockedApps.includes(a)).map((a) => <option key={a}>{a}</option>)}
            </select>
          ) : <button className="btn sm" onClick={() => void c.listRunningApps().then(setRunning).catch(() => setRunning([]))}>{t('settings.apps.pickRunning')}</button>}
          <input className="input" aria-label={t('settings.apps.nameLabel')} placeholder={t('settings.apps.placeholder')} value={manual} onChange={(e) => setManual(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && addApp(manual)} />
          <button className="btn sm" disabled={manual.trim() === ''} onClick={() => addApp(manual)}>{t('settings.apps.add')}</button>
        </div>
        <span className="muted small">{t('settings.apps.permission')}</span>
      </div>
    </section>
  );
}

/** Theme ids with their swatches. The names and descriptions are messages: `settings.theme.<id>.name` and `.note`. */
export const THEME_INFO: Array<{ id: ThemeId; colors: string[] }> = [
  { id: 'aurora', colors: ['#7c5cff', '#14b8a6', '#38bdf8', '#ff7a6e'] },
  { id: 'ocean', colors: ['#0284c7', '#14b8a6', '#6366f1', '#2dd4bf'] },
  { id: 'forest', colors: ['#15803d', '#ca8a04', '#0e7490', '#a3e635'] },
  { id: 'sunset', colors: ['#ea580c', '#db2777', '#7c3aed', '#fbbf24'] },
  { id: 'rose', colors: ['#e11d48', '#0d9488', '#4f46e5', '#fb923c'] },
  { id: 'graphite', colors: ['#475569', '#0f766e', '#1d4ed8', '#94a3b8'] },
];

/** The language choices: follow the device, or one of ours. */
const LANGUAGE_CHOICES: readonly LanguageSetting[] = ['system', ...LANGS];

/** Message keys for the background-sync periods (the periods themselves live in core/settings). */
const SYNC_INTERVAL_KEYS: Record<number, string | undefined> = {
  0: 'settings.sync.interval.m0',
  15: 'settings.sync.interval.m15',
  60: 'settings.sync.interval.m60',
  1440: 'settings.sync.interval.m1440',
  10080: 'settings.sync.interval.m10080',
};

export function islandHelp(mode: IslandMode, status: IslandStatus, t: TFunction): string {
  const base = t('settings.island.base');
  if (mode === 'off') return `${base} ${t('settings.island.off')}`;
  if (status === 'browser') return `${base} ${t('settings.island.browser')}`;
  if (status === 'unavailable') return `${base} ${t('settings.island.unavailable')}`;
  if (status === 'notch') return `${base} ${t('settings.island.notch')}`;
  if (status === 'float') return `${base} ${t('settings.island.float')}`;
  return base;
}
