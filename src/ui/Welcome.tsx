import { useState } from 'react';
import { useApp, useController } from './context';
import { LogoMark } from './Icons';
import { NotionForm } from './NotionForm';
import { useT } from './useT';

/** First run: a profile is only a title. No email, no password, no purchase. */
export function Welcome({ onStarted, onDone }: { onStarted: () => void; onDone: () => void }) {
  const c = useController();
  const t = useT();
  const profile = useApp((s) => s.profile);
  const [title, setTitle] = useState('');
  const [error, setError] = useState<string | null>(null);
  if (profile) {
    return (
      <div className="welcome"><div className="drag" />
        <div className="card">
          <div className="logo-lg"><LogoMark size={34} /></div>
          <div><h1>{t('shell.welcome.connectTitle')}</h1><p className="sub">{t('shell.welcome.connectIntro', { name: profile.title })}</p></div>
          <NotionForm onConnected={onDone} />
          <button className="btn ghost" onClick={onDone}>{t('shell.welcome.skip')}</button>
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
        <div><h1>{t('shell.welcome.title')}</h1><p className="sub">{t('shell.welcome.subtitle')}</p></div>
        <label className="field">{t('shell.welcome.nameLabel')}
          <input className="input" autoFocus placeholder={t('shell.welcome.namePlaceholder')} value={title} maxLength={60} onChange={(e) => { setTitle(e.target.value); setError(null); }} onKeyDown={(e) => e.key === 'Enter' && submit()} />
          <span className="hint">{t('shell.welcome.nameHint')}</span>
        </label>
        {error && <div className="banner err" role="alert">{error}</div>}
        <button className="btn primary" disabled={title.trim() === ''} onClick={submit}>{t('common.continue')}</button>
      </div>
    </div>
  );
}
