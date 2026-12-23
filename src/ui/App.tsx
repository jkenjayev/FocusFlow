import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { isImmersive, type Tab } from '../state/appStore';
import { relativeTime } from '../core/cycle';
import { DashboardView } from './DashboardView';
import { FocusView } from './FocusView';
import { MobileFocusView } from './MobileFocusView';
import { HistoryView } from './HistoryView';
import { IconChart, IconCheckSquare, IconCloud, IconGear, IconHeart, IconList, IconTimer, LogoMark } from './Icons';
import { QuotesView } from './QuotesView';
import { ScrollMemory } from './scrollMemory';
import { SettingsView } from './SettingsView';
import { TodosView } from './TodosView';
import { Welcome } from './Welcome';
import { MobileProgressView } from './phone/MobileProgressView';
import { MobileSettingsView } from './phone/MobileSettingsView';
import { useApp, useController } from './context';
import { useT } from './useT';

const NAV: ReadonlyArray<{ id: Tab; icon: ReactNode }> = [
  { id: 'focus', icon: <IconTimer /> },
  { id: 'todos', icon: <IconCheckSquare /> },
  { id: 'dashboard', icon: <IconChart /> },
  { id: 'history', icon: <IconList /> },
  { id: 'quotes', icon: <IconHeart /> },
  { id: 'settings', icon: <IconGear /> },
];

/** Phones have four tabs: history is a side of Progress, and the quotes are in Settings. */
const PHONE_NAV: ReadonlyArray<{ id: Tab; icon: ReactNode }> = NAV.filter((n) => n.id !== 'history' && n.id !== 'quotes');
const PHONE_HOME: Partial<Record<Tab, Tab>> = { history: 'dashboard', quotes: 'settings' };

export function App() {
  const c = useController();
  const t = useT();
  const ready = useApp((s) => s.ready);
  const profile = useApp((s) => s.profile);
  const tab = useApp((s) => s.tab);
  const sync = useApp((s) => s.sync);
  const connected = useApp((s) => Boolean(s.profile?.notionPageId));
  const mobile = useApp((s) => s.features.mobileLayout);

  const theme = useApp((s) => s.settings.theme);
  const appearance = useApp((s) => s.settings.appearance);
  const immersive = useApp(isImmersive);
  useEffect(() => {
    document.documentElement.dataset.platform = mobile ? 'mobile' : 'desktop';
    document.documentElement.dataset.theme = theme;
    document.documentElement.dataset.appearance = appearance;
  }, [theme, appearance, mobile]);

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
  const label: Record<Tab, string> = {
    focus: t('phase.focus'),
    todos: t('todos.nav'),
    dashboard: mobile ? t('phone.progress.title') : t('shell.nav.dashboard'),
    history: t('shell.nav.history'),
    quotes: t('shell.nav.quotes'),
    settings: t('shell.nav.settings'),
  };
  if (!profile || welcoming) return <Welcome onStarted={() => setWelcoming(true)} onDone={() => setWelcoming(false)} />;

  if (mobile) {
    const home = PHONE_HOME[tab] ?? tab;
    return (
      <div className={`shell mobile${tab === 'focus' ? ' on-focus' : ''}`}>
        <main className="content" ref={mainRef} onScroll={(e) => scrolls.save(tab, e.currentTarget.scrollTop)}>
          {home === 'focus' && <MobileFocusView />}
          {home === 'todos' && <TodosView />}
          {home === 'dashboard' && <MobileProgressView />}
          {home === 'settings' && <MobileSettingsView />}
        </main>
        {!immersive && (
          <nav className="sidebar" aria-label={t('shell.nav.main')}>
            {PHONE_NAV.map((n) => (
              <button key={n.id} className="nav-item" aria-current={home === n.id ? 'page' : undefined} onClick={() => c.setTab(n.id)}>{n.icon}{label[n.id]}</button>
            ))}
          </nav>
        )}
      </div>
    );
  }

  return (
    <div className="shell">
      <div className="drag" />
      <nav className="sidebar" aria-label={t('shell.nav.main')}>
        <div className="brand"><span className="brand-mark"><LogoMark /></span> FocusFlow</div>
        {NAV.map((n) => (
          <button key={n.id} className="nav-item" aria-current={tab === n.id ? 'page' : undefined} onClick={() => c.setTab(n.id)}>{n.icon}{label[n.id]}</button>
        ))}
        <div className="sidebar-foot">
          <button className="btn sm" disabled={!connected || sync.status === 'syncing'} onClick={() => void c.syncNow()} title={connected ? t('shell.sync.titleConnected') : t('shell.sync.connect')}>
            <IconCloud width={15} height={15} /> {!connected ? t('shell.sync.offline') : sync.status === 'syncing' ? t('shell.sync.syncing') : t('shell.sync.now')}
          </button>
          <span className="muted small" role="status">
            {!connected ? t('shell.sync.connect') : sync.status === 'error' ? t('shell.sync.problem') : `${sync.lastSyncAt === null ? t('shell.sync.never') : t('shell.sync.synced', { when: relativeTime(sync.lastSyncAt, Date.now(), t) })}${sync.pending ? ` · ${t('shell.sync.pending', { count: sync.pending })}` : ''}`}
          </span>
          <div className="profile-chip"><span className="avatar" aria-hidden="true">{profile.title.slice(0, 1).toUpperCase()}</span><div><b>{profile.title}</b><span>{t('shell.profile.free')}</span></div></div>
        </div>
      </nav>
      <main className="content" ref={mainRef} onScroll={(e) => scrolls.save(tab, e.currentTarget.scrollTop)}>
        {tab === 'focus' && <FocusView />}
        {tab === 'todos' && <TodosView />}
        {tab === 'dashboard' && <DashboardView />}
        {tab === 'history' && <HistoryView />}
        {tab === 'quotes' && <QuotesView />}
        {tab === 'settings' && <SettingsView />}
      </main>
    </div>
  );
}
