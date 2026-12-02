import { StrictMode, useCallback, useEffect, useState } from 'react';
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
  // Opened and closed by the app, which watches the real cursor (this window ignores the mouse while
  // closed): over the camera opens it, away from the open notch closes it.
  const [expanded, setExpanded] = useState(false);
  const [shown, setShown] = useState(true);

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
    const open = listen<boolean>('island-expanded', (e) => setExpanded(e.payload === true));
    void invoke<boolean>('island_get_expanded').then((v) => setExpanded(v === true)).catch(() => undefined);
    return () => {
      clearInterval(t);
      void un.then((f) => f());
      void fade.then((f) => f());
      void open.then((f) => f());
    };
  }, []);

  // The app's cursor zone follows the open shape's real height (a goal line or music row makes it taller).
  const fit = useCallback((height: number) => void invoke('island_fit', { height }).catch(() => undefined), []);

  if (!state) return null;
  return (
    <div className="island-fade" data-shown={shown}>
      <IslandView state={state} now={now} shape={shape} expanded={expanded} onFit={fit} onAction={(id) => void invoke('island_action', { id }).catch(() => undefined)} onSeek={(seconds) => void invoke('player_seek', { seconds }).catch(() => undefined)} />
    </div>
  );
}

createRoot(document.getElementById('root') as HTMLElement).render(
  <StrictMode>
    <Island />
  </StrictMode>,
);
