import { useState } from 'react';
import { SettingRow } from './components';
import { useApp, useController } from './context';
import { useT } from './useT';

/** Phones: add the FocusFlow widgets to the home screen. (On the Mac, widgets are added from the system's Edit Widgets.) */
export function WidgetRows() {
  const c = useController();
  const t = useT();
  const phone = useApp((s) => s.features.mobileLayout);
  const [note, setNote] = useState<'asked' | 'failed' | null>(null);
  if (!phone) return null;

  const add = async (kind: 'timer' | 'today' | 'dashboard') => setNote((await c.pinWidget(kind)) ? 'asked' : 'failed');

  return (
    <SettingRow name={t('settings.widgets.name')} desc={t('settings.widgets.desc')}>
      <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
        <button className="btn sm" onClick={() => void add('timer')}>{t('settings.widgets.timer')}</button>
        <button className="btn sm" onClick={() => void add('today')}>{t('settings.widgets.today')}</button>
        <button className="btn sm" onClick={() => void add('dashboard')}>{t('settings.widgets.dashboard')}</button>
        {note && <span className={`chip ${note === 'failed' ? 'warn' : 'ok'}`} role="status">{t(`settings.widgets.${note}`)}</span>}
      </div>
    </SettingRow>
  );
}
