import { StrictMode, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import type { IslandState } from './core/island';
import { THEMES } from './core/types';
import './i18n/messages'; // each window is its own JS context: register the translations here
import { IslandView } from './ui/IslandView';
import './styles.css';

const shape = new URLSearchParams(window.location.search).get('shape') === 'float' ? 'float' : 'notch';

function Island() {
  const [state, setState] = useState<IslandState | null>(null);
  const [now, setNow] = useState(Date.now());
  const [expanded, setExpanded] = useState(false);
  const collapseTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 250);
    const un = listen<string>('island-state', (e) => {
      try {
        const s = JSON.parse(e.payload) as IslandState;
        setState(s);
        if ((THEMES as readonly string[]).includes(s.theme)) document.documentElement.dataset.theme = s.theme;
      } catch {
        /* ignore a malformed update */
      }
    });
    return () => {
      clearInterval(t);
      void un.then((f) => f());
    };
  }, []);

  const grow = (open: boolean) => {
    setExpanded(open);
    void invoke('island_set_expanded', { expanded: open }).catch(() => undefined);
  };
  const enter = () => {
    if (collapseTimer.current) clearTimeout(collapseTimer.current);
    if (!expanded) grow(true);
  };
  // A short grace period so a slight cursor wobble does not collapse it under the user.
  const leave = () => {
    collapseTimer.current = setTimeout(() => grow(false), 450);
  };

  if (!state) return null;
  return (
    <div onMouseEnter={enter} onMouseLeave={leave} style={{ height: '100vh' }}>
      <IslandView state={state} now={now} shape={shape} expanded={expanded} onAction={(id) => void invoke('island_action', { id }).catch(() => undefined)} onSeek={(seconds) => void invoke('player_seek', { seconds }).catch(() => undefined)} />
    </div>
  );
}

createRoot(document.getElementById('root') as HTMLElement).render(
  <StrictMode>
    <Island />
  </StrictMode>,
);
