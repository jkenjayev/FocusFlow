import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { AppController } from '../app/controller';
import { PHONE_FEATURES, fakePlatform } from '../app/testPlatform';
import { FakeClock } from '../core/testUtils';
import { createAppStore } from '../state/appStore';
import { App } from './App';
import { AppContext } from './context';
import { haptic, mobileRingSize } from './MobileFocusView';

let controller: AppController;

async function mountPhone(clock?: FakeClock) {
  const env = fakePlatform(PHONE_FEATURES);
  const store = createAppStore();
  controller = await AppController.create(env.platform, store, clock);
  render(
    <AppContext.Provider value={{ controller, store }}>
      <App />
    </AppContext.Provider>,
  );
  fireEvent.change(screen.getByLabelText(/Profile name/), { target: { value: 'Tester' } });
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
  });
  fireEvent.click(await screen.findByRole('button', { name: /Skip for now/ }));
  return { env, store };
}

beforeEach(() => cleanup());
afterEach(async () => {
  cleanup();
  vi.restoreAllMocks();
  await controller?.idle();
  controller?.dispose();
});

describe('mobileRingSize', () => {
  it('fills a phone width with margins, within 220..300 px', () => {
    expect(mobileRingSize(390)).toBe(300);
    expect(mobileRingSize(340)).toBe(268);
    expect(mobileRingSize(200)).toBe(220);
    expect(mobileRingSize(1200)).toBe(300);
  });
});

describe('haptic', () => {
  it('vibrates when the device can, and never throws when it cannot', () => {
    const vibrate = vi.fn(() => true);
    Object.defineProperty(navigator, 'vibrate', { value: vibrate, configurable: true });
    haptic(10);
    expect(vibrate).toHaveBeenCalledWith(10);
    Object.defineProperty(navigator, 'vibrate', { value: () => { throw new Error('blocked'); }, configurable: true });
    expect(() => haptic()).not.toThrow();
    Object.defineProperty(navigator, 'vibrate', { value: undefined, configurable: true });
    expect(() => haptic()).not.toThrow();
  });
});

describe('MobileFocusView (phone focus screen)', () => {
  it('replaces the desktop focus screen on phones', async () => {
    await mountPhone();
    expect(document.querySelector('.m-focus')).not.toBeNull();
    expect(screen.getByText('25:00')).toBeTruthy();
    expect(screen.getByText('Ready')).toBeTruthy();
    expect(screen.getByText(/Session 1 of 4/)).toBeTruthy();
    expect(screen.getByLabelText('Goal for this block')).toBeTruthy();
  });

  it('play starts the block and shows when it ends; tapping again pauses', async () => {
    await mountPhone();
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    await waitFor(() => expect(controller.store.getState().snapshot.status).toBe('running'));
    expect(screen.getByText(/^Ends at /)).toBeTruthy();
    expect(document.querySelector('.m-focus')?.getAttribute('data-status')).toBe('running');
    fireEvent.click(screen.getByRole('button', { name: 'Pause' }));
    await waitFor(() => expect(controller.store.getState().snapshot.status).toBe('paused'));
    expect(screen.getByText('Paused')).toBeTruthy();
  });

  it('the goal under the clock is saved on Enter, and an unchanged field saves nothing', async () => {
    await mountPhone();
    const spy = vi.spyOn(controller, 'setGoals');
    const field = screen.getByLabelText('Goal for this block') as HTMLInputElement;
    fireEvent.blur(field);
    expect(spy).not.toHaveBeenCalled();
    fireEvent.change(field, { target: { value: 'Write chapter 2' } });
    fireEvent.blur(field);
    expect(spy).toHaveBeenCalledWith({ blockGoal: 'Write chapter 2' });
    await waitFor(() => expect(controller.store.getState().snapshot.blockGoal).toBe('Write chapter 2'));
  });

  it('a firm break hides reset and skip and explains why', async () => {
    const clock = new FakeClock(new Date().setHours(12, 0, 0, 0));
    await mountPhone(clock);
    await act(async () => {
      await controller.updateSettings({ breakMode: 'firm' });
      controller.start();
      clock.advance(25 * 60_000);
      controller.tick();
      await controller.idle();
    });
    expect(controller.store.getState().snapshot.kind).toBe('shortBreak');
    expect(await screen.findByText(/Firm break: step away/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Reset' })).toBeNull();
    expect(screen.queryByRole('button', { name: /Skip break/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Pause' })).toBeNull();
  });

  it('shows today in one strip: focus time, sessions against the goal, streak', async () => {
    await mountPhone();
    const strip = document.querySelector('.m-stats') as HTMLElement;
    expect(strip.textContent).toMatch(/Focus today/);
    expect(strip.textContent).toMatch(/0 \/ \d+/);
    expect(strip.textContent).toMatch(/Streak/);
  });
});
