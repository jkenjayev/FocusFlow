import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { formatClock } from './core/format';
import './i18n/messages'; // each window is its own JS context: register the translations here
import { OverlayView, overlayShouldAutoClose, parseOverlayParams } from './ui/OverlayView';
import './styles.css';

function Overlay() {
  const [params, setParams] = useState(() => parseOverlayParams(window.location.search));
  const [now, setNow] = useState(Date.now());

  // The break screen turns into the quote screen in place (no new window, no flash of desktop).
  useEffect(() => {
    const un = listen<string>('overlay-update', (e) => {
      const next = parseOverlayParams(e.payload);
      if (next) setParams(next);
    });
    return () => void un.then((f) => f());
  }, []);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, []);

  const remaining = params ? Math.max(0, params.endsAt - now) / 1000 : 0;
  const skip = () => void invoke('overlay_skip').catch(() => undefined);
  const close = () => void invoke('overlay_hide').catch(() => undefined);
  const like = () => params?.quoteId && void invoke('overlay_quote_like', { id: params.quoteId }).catch(() => undefined);
  const start = () => void invoke('overlay_quote_start').catch(() => undefined);

  // Safety net for break screens only: never leave a full-screen window behind if the main window
  // is gone. The quote screen stays until the user starts focusing or closes it.
  useEffect(() => {
    if (params && overlayShouldAutoClose(params, now)) void invoke('overlay_hide').catch(() => undefined);
  }, [now, params]);

  // Palette of the main app.
  useEffect(() => {
    if (params) document.documentElement.dataset.theme = params.theme;
  }, [params]);

  if (!params) return null;
  return <OverlayView params={params} clock={formatClock(remaining)} onSkip={skip} onLike={like} onStart={start} onClose={close} />;
}

createRoot(document.getElementById('root') as HTMLElement).render(
  <StrictMode>
    <Overlay />
  </StrictMode>,
);
