import { AMBIENCES, type Ambience } from '../../core/types';
import { useApp, useController } from '../context';
import { useT } from '../useT';

const LABEL: Record<Ambience, string> = { off: 'common.off', rain: 'phone.sound.rain', brown: 'phone.sound.brown', white: 'phone.sound.white' };

/** Choose the focus sound and how loud it is. Choosing one lets you hear it. */
export function AmbienceRows() {
  const c = useController();
  const t = useT();
  const kind = useApp((s) => s.settings.ambience);
  const volume = useApp((s) => s.settings.ambienceVolume);
  return (
    <div className="sound-rows">
      <div className="sound-choices" role="group" aria-label={t('phone.sound.title')}>
        {AMBIENCES.map((a) => (
          <button key={a} aria-pressed={kind === a} onClick={() => void c.updateSettings({ ambience: a })}>{t(LABEL[a])}</button>
        ))}
      </div>
      {kind !== 'off' && (
        <label className="sound-volume">
          <span>{t('phone.sound.volume')}</span>
          <input type="range" min={5} max={100} step={5} value={volume} onChange={(e) => void c.updateSettings({ ambienceVolume: Number(e.target.value) })} />
        </label>
      )}
      <p className="muted small">{t('phone.sound.hint')}</p>
    </div>
  );
}
