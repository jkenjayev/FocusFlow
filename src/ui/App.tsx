import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import type { Tab } from '../state/appStore';
import { relativeTime } from '../core/cycle';
import { DashboardView } from './DashboardView';
import { FocusView } from './FocusView';
import { HistoryView } from './HistoryView';
import { IconChart, IconCloud, IconGear, IconHeart, IconList, IconTimer, LogoMark } from './Icons';
import { QuotesView } from './QuotesView';
import { ScrollMemory } from './scrollMemory';
import { SettingsView } from './SettingsView';
import { Welcome } from './Welcome';
import { useApp, useController } from './context';

const NAV: Array<{ id: Tab; label: string; icon: ReactNode }> = [
  { id: 'focus', label: 'Focus', icon: <IconTimer /> },
  { id: 'dashboard', label: 'Dashboard', icon: <IconChart /> },
  { id: 'history', label: 'History', icon: <IconList /> },
  { id: 'quotes', label: 'Quotes', icon: <IconHeart /> },
  { id: 'settings', label: 'Settings', icon: <IconGear /> },
];

export function App() {
  const c = useController();
  const ready = useApp((s) => s.ready);
  const profile = useApp((s) => s.profile);
  const tab = useApp((s) => s.tab);
  const sync = useApp((s) => s.sync);
  const connected = useApp((s) => Boolean(s.profile?.notionPageId));
  const mobile = useApp((s) => s.features.mobileLayout);

  const theme = useApp((s) => s.settings.theme);
  const appearance = useApp((s) => s.settings.appearance);
  const mobileAttr = useApp((s) => s.features.mobileLayout);
  useEffect(() => {
    document.documentElement.dataset.platform = mobileAttr ? 'mobile' : 'desktop';
    document.documentElement.dataset.theme = theme;
    document.documentElement.dataset.appearance = appearance;
  }, [theme, appearance, mobileAttr]);

  // The welcome flow (profile, then optional Notion) stays up until the user finishes it.
  const [welcoming, setWelcoming] = useState(false);

  // All pages share one scrolling area: give every page its own scroll position.
  const mainRef = useRef<HTMLElement>(null);
  const scrolls = useRef(new ScrollMemory<Tab>()).current;
  const showingMain = ready && profile !== null && !welcoming;
  useLayoutEffect(() => {
    if (mainRef.current) mainRef.current.scrollTop = scrolls.positionFor(tab);
  }, [tab, showingMain, scrolls]);

  if (!ready) return null;
  if (!profile || welcoming) return <Welcome onStarted={() => setWelcoming(true)} onDone={() => setWelcoming(false)} />;

  return (
    <div className={`shell${mobile ? ' mobile' : ''}`}>
      {!mobile && <div className="drag" />}
      <nav className="sidebar" aria-label="Main">
        <div className="brand"><span className="brand-mark"><LogoMark /></span> FocusFlow</div>
        {NAV.map((n) => (
          <button key={n.id} className="nav-item" aria-current={tab === n.id ? 'page' : undefined} onClick={() => c.setTab(n.id)}>{n.icon}{n.label}</button>
        ))}
        <div className="sidebar-foot">
          <button className="btn sm" disabled={!connected || sync.status === 'syncing'} onClick={() => void c.syncNow()} title={connected ? 'Sync with Notion now' : 'Connect Notion in Settings'}>
            <IconCloud width={15} height={15} /> {!connected ? 'Offline mode' : sync.status === 'syncing' ? 'Syncing…' : 'Sync now'}
          </button>
          <span className="muted small" role="status">
            {!connected ? 'Connect Notion in Settings' : sync.status === 'error' ? 'Sync problem: see Settings' : `Synced ${relativeTime(sync.lastSyncAt, Date.now())}${sync.pending ? ` · ${sync.pending} pending` : ''}`}
          </span>
          <div className="profile-chip"><span className="avatar" aria-hidden="true">{profile.title.slice(0, 1).toUpperCase()}</span><div><b>{profile.title}</b><span>Free profile</span></div></div>
        </div>
      </nav>
      <main className="content" ref={mainRef} onScroll={(e) => scrolls.save(tab, e.currentTarget.scrollTop)}>
        {tab === 'focus' && <FocusView />}
        {tab === 'dashboard' && <DashboardView />}
        {tab === 'history' && <HistoryView />}
        {tab === 'quotes' && <QuotesView />}
        {tab === 'settings' && <SettingsView />}
      </main>
    </div>
  );
}
