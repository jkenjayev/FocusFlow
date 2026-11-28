import { useState } from 'react';
import { useApp, useController } from './context';
import { IconCheck } from './Icons';

/** Page link + token. Used on the welcome screen and in Settings. The token is never shown again. */
export function NotionForm({ onConnected, compact = false }: { onConnected?: () => void; compact?: boolean }) {
  const c = useController();
  const profile = useApp((s) => s.profile);
  const hasToken = useApp((s) => s.hasToken);
  const platform = useApp((s) => s.platform);
  const where = platform === 'android' ? 'in this app’s private storage on your phone (other apps cannot read it)' : platform === 'tauri' ? 'in your Mac Keychain, not in a file' : 'in memory only (this is a browser preview)';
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
          <li>In Notion open <b>Settings → Connections → Develop or manage integrations</b> and create an <b>internal</b> integration (free).</li>
          <li>Copy its <b>Internal Integration Secret</b>. Paste it below. It is stored {where}.</li>
          <li>Create or open a Notion page, <b>••• → Connections</b> → add your integration, then copy the page link.</li>
        </ol>
      )}
      <label className="field">Notion page link
        <input className="input" placeholder="https://www.notion.so/My-Focus-Page-…" value={url} onChange={(e) => setUrl(e.target.value)} spellCheck={false} autoComplete="off" />
        <span className="hint">FocusFlow creates its databases inside this page.</span>
      </label>
      <label className="field">Integration token
        <input className="input" type="password" placeholder={hasToken ? '•••••••• saved in Keychain (leave empty to keep)' : 'ntn_…'} value={token} onChange={(e) => setToken(e.target.value)} spellCheck={false} autoComplete="off" />
      </label>
      {error && <div className="banner err" role="alert">{error}</div>}
      <div className="row">
        <button className="btn primary" disabled={busy || url.trim() === ''} onClick={submit}>{busy ? 'Connecting…' : <><IconCheck /> Connect & sync</>}</button>
      </div>
    </div>
  );
}
