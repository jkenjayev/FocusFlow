import { StrictMode, useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { invoke } from '@tauri-apps/api/core';
import { formatClock } from './core/format';
import { OverlayView, parseOverlayParams } from './ui/OverlayView';
import './styles.css';

function Overlay() {
  const params = useMemo(() => parseOverlayParams(window.location.search), []);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, []);

  const remaining = params ? Math.max(0, params.endsAt - now) / 1000 : 0;
  const skip = () => void invoke('overlay_skip').catch(() => undefined);
  const close = () => void invoke('overlay_hide').catch(() => undefined);
  const like = () => params?.quoteId && void invoke('overlay_quote_like', { id: params.quoteId }).catch(() => undefined);
  const start = () => void invoke('overlay_quote_start').catch(() => undefined);

  // The quote screen closes itself when its time is up.
  useEffect(() => {
    if (params?.kind === 'quote' && now >= params.endsAt) void invoke('overlay_hide').catch(() => undefined);
  }, [now, params]);

  // Safety net: never leave a full-screen window behind if the main window is gone.
  useEffect(() => {
    if (params && now > params.endsAt + 15_000) void invoke('overlay_hide').catch(() => undefined);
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
