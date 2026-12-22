import { afterEach, expect, it, vi } from 'vitest';
import { haptic } from './haptic';

const setVibrate = (value: unknown) => Object.defineProperty(navigator, 'vibrate', { value, configurable: true });
afterEach(() => setVibrate(undefined));

it('vibrates when the device can, and never throws when it cannot', () => {
  const vibrate = vi.fn(() => true);
  setVibrate(vibrate);
  haptic(10);
  expect(vibrate).toHaveBeenCalledWith(10);
  setVibrate(() => { throw new Error('blocked'); });
  expect(() => haptic()).not.toThrow();
  setVibrate(undefined);
  expect(() => haptic()).not.toThrow();
});
