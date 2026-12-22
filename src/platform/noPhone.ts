import type { AmbiencePort, PosturePort, SilencePort } from './ports';

/** The phone-only ports on devices that are not phones: nothing to sense, play or silence. */
export function noPhonePorts(): { posture: PosturePort; ambience: AmbiencePort; silence: SilencePort } {
  const noop = async () => undefined;
  return {
    posture: { watch: noop, hold: noop, onChange: async () => () => undefined },
    ambience: { start: noop, stop: noop },
    silence: { access: async () => 'unavailable', openSettings: noop },
  };
}
