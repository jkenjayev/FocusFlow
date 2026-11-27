import { useState } from 'react';
import { useApp, useController } from './context';
import { LogoMark } from './Icons';
import { NotionForm } from './NotionForm';

/** First run: a profile is only a title. No email, no password, no purchase. */
export function Welcome({ onStarted, onDone }: { onStarted: () => void; onDone: () => void }) {
  const c = useController();
  const profile = useApp((s) => s.profile);
  const [title, setTitle] = useState('');
  const [error, setError] = useState<string | null>(null);
  if (profile) {
    return (
      <div className="welcome"><div className="drag" />
        <div className="card">
          <div className="logo-lg"><LogoMark size={34} /></div>
          <div><h1>Connect Notion</h1><p className="sub">Hi {profile.title}! Link a Notion page to back up your sessions and use the same data on every device. You can also do this later in Settings.</p></div>
          <NotionForm onConnected={onDone} />
          <button className="btn ghost" onClick={onDone}>Skip for now, use offline</button>
        </div>
      </div>
    );
  }

  const submit = async () => {
    onStarted(); // keep the welcome flow open once the profile exists
    const res = await c.createProfile(title);
    if (!res.ok) setError(res.message);
  };

  return (
    <div className="welcome"><div className="drag" />
      <div className="card">
        <div className="logo-lg"><LogoMark size={34} /></div>
        <div><h1>Welcome to FocusFlow</h1><p className="sub">Deep work in rhythm: focus blocks, short and long breaks, a quiet screen, and your data synced through Notion. Free, no account.</p></div>
        <label className="field">Profile name
          <input className="input" autoFocus placeholder="e.g. Alex" value={title} maxLength={60} onChange={(e) => { setTitle(e.target.value); setError(null); }} onKeyDown={(e) => e.key === 'Enter' && submit()} />
          <span className="hint">Just a title for your profile. Nothing else is needed.</span>
        </label>
        {error && <div className="banner err" role="alert">{error}</div>}
        <button className="btn primary" disabled={title.trim() === ''} onClick={submit}>Continue</button>
      </div>
    </div>
  );
}
