import { StrictMode, useCallback, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import type { IslandState } from './core/island';
import { THEMES } from './core/types';
import './i18n/messages'; // each window is its own JS context: register the translations here
import { PopoverView, type PopoverAction } from './ui/PopoverView';
import { useFitHeight } from './ui/useFitHeight';
import './styles.css';

function parse(payload: string): IslandState | null {
  try {
    const s = JSON.parse(payload) as IslandState;
    if ((THEMES as readonly string[]).includes(s.theme)) document.documentElement.dataset.theme = s.theme;
    return s;
  } catch {
    return null;
  }
}

function Popover() {
  const [state, setState] = useState<IslandState | null>(null);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 250);
    // The window may be created after the last update was sent: ask for it, then follow updates.
    void invoke<string | null>('island_last_state').then((p) => p && setState(parse(p))).catch(() => undefined);
    const un = listen<string>('island-state', (e) => setState(parse(e.payload)));
    return () => {
      clearInterval(t);
      void un.then((f) => f());
    };
  }, []);

  // The window follows the card's height: a quote card or goal never gets cut off.
  const fit = useCallback((height: number) => void invoke('popover_fit', { height }).catch(() => undefined), []);
  useFitHeight('.pop', state !== null, fit);

  if (!state) return null;
  return <PopoverView state={state} now={now} onAction={(id: PopoverAction) => void invoke('popover_action', { id }).catch(() => undefined)} onSeek={(seconds) => void invoke('player_seek', { seconds }).catch(() => undefined)} />;
}

createRoot(document.getElementById('root') as HTMLElement).render(
  <StrictMode>
    <Popover />
  </StrictMode>,
);
