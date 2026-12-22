import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { relativeTime } from '../../core/cycle';
import { likedQuotes } from '../../core/quotes';
import { LANGUAGE_NAMES } from '../../i18n';
import { IconBack, IconChevron } from '../Icons';
import { QuotesView } from '../QuotesView';
import { BreaksCard, LookCard, RhythmCard, SettingsFooter, SignalsCard, SyncCard } from '../SettingsView';
import { SettingRow, Toggle } from '../components';
import { useApp, useController } from '../context';
import { useLang, useT } from '../useT';
import { AmbienceRows } from './AmbienceRows';
import { useBackClose } from './useBackClose';

interface Section {
  id: string;
  name: string;
  /** What it is set to now, so most questions are answered without opening it. */
  now: string;
  page: ReactNode;
}

/** Settings on a phone: a short list that says what each part is set to, and one page per part. */
export function MobileSettingsView() {
  const t = useT();
  const sections = useSections();
  const [openId, setOpenId] = useState<string | null>(null);
  const open = sections.find((x) => x.id === openId);
  const close = () => setOpenId(null);
  const root = useRef<HTMLDivElement>(null);
  useBackClose(open !== undefined, close);
  useLayoutEffect(() => {
    const scroller = root.current?.closest('.content');
    if (scroller && open) scroller.scrollTop = 0;
  }, [open?.id]);

  if (open) {
    return (
      <div ref={root}>
        <button className="set-back" onClick={close}><IconBack /> {t('settings.title')}</button>
        {open.page}
      </div>
    );
  }
  return (
    <div className="page" ref={root}>
      <div className="page-head"><h1>{t('settings.title')}</h1></div>
      <ul className="set-list">
        {sections.map((x) => (
          <li key={x.id}>
            <button onClick={() => setOpenId(x.id)}><b>{x.name}</b><span>{x.now}</span><IconChevron /></button>
          </li>
        ))}
      </ul>
      <SettingsFooter />
    </div>
  );
}

function useSections(): Section[] {
  const t = useT();
  const lang = useLang();
  const s = useApp((x) => x.settings);
  const connected = useApp((x) => Boolean(x.profile?.notionPageId));
  const sync = useApp((x) => x.sync);
  const likes = useApp((x) => x.likes);
  const liked = likedQuotes(likes).length;
  const faceDown = useApp((x) => x.features.faceDown) && s.faceDownFocus;
  const page = (card: ReactNode) => <div className="page">{card}</div>;
  return [
    { id: 'focus', name: t('phone.focus.title'), now: faceDown ? t('phone.faceDown.short') : t(s.ambience === 'off' ? 'phone.focus.plain' : `phone.sound.${s.ambience}`), page: page(<FocusModeCard />) },
    { id: 'rhythm', name: t('settings.rhythm.title'), now: t('phone.rhythm.now', { focus: s.focusMinutes, short: s.shortBreakMinutes, long: s.longBreakMinutes }), page: page(<RhythmCard />) },
    { id: 'breaks', name: t('settings.breaks.title'), now: s.breakMode === 'firm' ? t('settings.breaks.mode.firm') : t('settings.breaks.mode.flexible'), page: page(<BreaksCard />) },
    { id: 'signals', name: t('settings.signals.title'), now: !s.soundEnabled || s.signalVolume === 0 ? t('settings.signals.silent') : `${s.signalVolume}%`, page: page(<SignalsCard />) },
    { id: 'look', name: t('settings.appearance.title'), now: `${t(`settings.theme.${s.theme}.name`)}, ${LANGUAGE_NAMES[lang]}`, page: page(<LookCard />) },
    { id: 'quotes', name: t('shell.nav.quotes'), now: t('shell.quotes.likedTab', { count: liked }), page: <QuotesView /> },
    { id: 'sync', name: t('settings.sync.title'), now: !connected ? t('settings.sync.offline') : sync.status === 'error' ? t('settings.sync.attention') : relativeTime(sync.lastSyncAt, Date.now(), t), page: page(<SyncCard />) },
  ];
}

/** What the phone itself does to help while a focus block runs. */
function FocusModeCard() {
  const c = useController();
  const t = useT();
  const s = useApp((x) => x.settings);
  const features = useApp((x) => x.features);
  const silence = useApp((x) => x.silence);
  return (
    <section className="card" aria-labelledby="h-phone-focus">
      <div className="card-title"><h2 id="h-phone-focus">{t('phone.focus.title')}</h2></div>
      {features.faceDown && (
        <SettingRow name={t('phone.faceDown.name')} desc={t('phone.faceDown.desc')}>
          <Toggle label={t('phone.faceDown.name')} checked={s.faceDownFocus} onChange={(v) => void c.updateSettings({ faceDownFocus: v })} />
        </SettingRow>
      )}
      {silence !== 'unavailable' && (
        <SettingRow name={t('phone.silence.name')} desc={silence === 'needed' ? t('phone.silence.needed') : t('phone.silence.desc')}>
          <Toggle label={t('phone.silence.name')} checked={s.dndDuringFocus && silence === 'granted'} onChange={c.setSilence} />
        </SettingRow>
      )}
      {features.ambience && <SettingRow name={t('phone.sound.title')}><AmbienceRows /></SettingRow>}
    </section>
  );
}
