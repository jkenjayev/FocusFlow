import { Fragment, useState } from 'react';
import { useApp, useController } from './context';
import { IconCheck } from './Icons';
import { useT } from './useT';

/** Message text where `<b>…</b>` marks bold parts (the messages are our own, never user input). */
function Rich({ text }: { text: string }) {
  return (
    <>
      {text.split(/<b>(.*?)<\/b>/).map((part, i) => (i % 2 === 1 ? <b key={i}>{part}</b> : <Fragment key={i}>{part}</Fragment>))}
    </>
  );
}

/** Page link + token. Used on the welcome screen and in Settings. The token is never shown again. */
export function NotionForm({ onConnected, compact = false }: { onConnected?: () => void; compact?: boolean }) {
  const c = useController();
  const t = useT();
  const profile = useApp((s) => s.profile);
  const hasToken = useApp((s) => s.hasToken);
  const platform = useApp((s) => s.platform);
  const step2 = platform === 'android' ? t('shell.notion.step2.android') : platform === 'ios' ? t('shell.notion.step2.ios') : platform === 'tauri' ? t('shell.notion.step2.tauri') : t('shell.notion.step2.web');
  const [url, setUrl] = useState(profile?.notionPageUrl ?? '');
  const [token, setToken] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setBusy(true);
    setError(null);
    const res = await c.connectNotion({ pageUrl: url, token });
    setBusy(false);
    if (res.ok) {
      setToken('');
      onConnected?.();
    } else setError(res.message);
  };

  return (
    <div style={{ display: 'grid', gap: 14 }}>
      {!compact && (
        <ol className="steps">
          <li><Rich text={t('shell.notion.step1')} /></li>
          <li><Rich text={step2} /></li>
          <li><Rich text={t('shell.notion.step3')} /></li>
        </ol>
      )}
      <label className="field">{t('shell.notion.pageLabel')}
        <input className="input" placeholder="https://www.notion.so/My-Focus-Page-…" value={url} onChange={(e) => setUrl(e.target.value)} spellCheck={false} autoComplete="off" />
        <span className="hint">{t('shell.notion.pageHint')}</span>
      </label>
      <label className="field">{t('shell.notion.tokenLabel')}
        <input className="input" type="password" placeholder={hasToken ? t('shell.notion.tokenSaved') : 'ntn_…'} value={token} onChange={(e) => setToken(e.target.value)} spellCheck={false} autoComplete="off" />
      </label>
      {error && <div className="banner err" role="alert">{error}</div>}
      <div className="row">
        <button className="btn primary" disabled={busy || url.trim() === ''} onClick={submit}>{busy ? t('shell.notion.connecting') : <><IconCheck /> {t('shell.notion.connect')}</>}</button>
      </div>
    </div>
  );
}
