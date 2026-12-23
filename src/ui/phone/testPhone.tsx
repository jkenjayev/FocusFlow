import { act, fireEvent, render, screen } from '@testing-library/react';
import { AppController } from '../../app/controller';
import { PHONE_FEATURES, fakePlatform } from '../../app/testPlatform';
import { FakeClock } from '../../core/testUtils';
import type { SessionRecord } from '../../core/types';
import { createAppStore } from '../../state/appStore';
import { App } from '../App';
import { AppContext } from '../context';

/** The whole app as a phone shows it, with a profile, at noon today. For tests only. */
export async function mountPhone(records: SessionRecord[] = []) {
  const env = fakePlatform(PHONE_FEATURES);
  if (records.length > 0) {
    await env.kv.set('data.json', JSON.stringify({ version: 1, records: Object.fromEntries(records.map((r) => [r.id, r])) }));
  }
  const store = createAppStore();
  const clock = new FakeClock(new Date().setHours(12, 0, 0, 0));
  const controller = await AppController.create(env.platform, store, clock);
  await controller.createProfile('Tester');
  render(
    <AppContext.Provider value={{ controller, store }}>
      <App />
    </AppContext.Provider>,
  );
  /** Lets `minutes` pass on the timer. */
  const pass = (minutes: number) =>
    act(async () => {
      clock.advance(minutes * 60_000);
      controller.tick();
      await controller.idle();
    });
  const tap = (name: string | RegExp) => act(async () => void fireEvent.click(screen.getByRole('button', { name })));
  return { env, store, controller, clock, pass, tap };
}
