import { StrictMode, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import type { IslandState } from './core/island';
import { THEMES } from './core/types';
import './i18n/messages'; // each window is its own JS context: register the translations here
import { IslandView } from './ui/IslandView';
import './styles.css';

/** How long the open panel fades before the window shrinks (ms). */
const CLOSE_FADE_MS = 180;

const shape = new URLSearchParams(window.location.search).get('shape') === 'float' ? 'float' : 'notch';

function Island() {
  const [state, setState] = useState<IslandState | null>(null);
  const [now, setNow] = useState(Date.now());
  const [expanded, setExpanded] = useState(false);
  const [closing, setClosing] = useState(false);
  const [shown, setShown] = useState(true);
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
    // The app fades the island out before it removes the window, and back in if it returns.
    const fade = listen<boolean>('island-fade', (e) => setShown(e.payload === true));
    return () => {
      clearInterval(t);
      void un.then((f) => f());
      void fade.then((f) => f());
    };
  }, []);

  const grow = (open: boolean) => {
    if (open) {
      setClosing(false);
      setExpanded(true);
      void invoke('island_set_expanded', { expanded: true }).catch(() => undefined);
      return;
    }
    // Let the open panel fade away first, then shrink the window (no abrupt cut).
    setClosing(true);
    if (collapseTimer.current) clearTimeout(collapseTimer.current);
    collapseTimer.current = setTimeout(() => {
      setExpanded(false);
      setClosing(false);
      void invoke('island_set_expanded', { expanded: false }).catch(() => undefined);
    }, CLOSE_FADE_MS);
  };
  const enter = () => {
    if (collapseTimer.current) clearTimeout(collapseTimer.current);
    if (!expanded || closing) grow(true);
  };
  // A short grace period so a slight cursor wobble does not collapse it under the user.
  const leave = () => {
    if (collapseTimer.current) clearTimeout(collapseTimer.current);
    collapseTimer.current = setTimeout(() => grow(false), 450);
  };

  if (!state) return null;
  return (
    <div className="island-fade" data-shown={shown} onMouseEnter={enter} onMouseLeave={leave} style={{ height: '100vh' }}>
      <IslandView state={state} now={now} shape={shape} expanded={expanded} closing={closing} onAction={(id) => void invoke('island_action', { id }).catch(() => undefined)} onSeek={(seconds) => void invoke('player_seek', { seconds }).catch(() => undefined)} />
    </div>
  );
}

createRoot(document.getElementById('root') as HTMLElement).render(
  <StrictMode>
    <Island />
  </StrictMode>,
);
