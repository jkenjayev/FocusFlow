import { afterEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { record } from '../../core/testUtils';
import { mountPhone } from './testPhone';

let p: Awaited<ReturnType<typeof mountPhone>>;
afterEach(async () => {
  cleanup();
  await new Promise((r) => setTimeout(r, 20)); // a closed page takes its history entry out a moment later
  await p.controller.idle();
  p.controller.dispose();
});

const at = (daysAgo: number, hour: number) => {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  return d.setHours(hour, 0, 0, 0);
};
const back = () => act(() => void window.dispatchEvent(new PopStateEvent('popstate')));

describe('phone tabs', () => {
  it('has four; history and quotes live inside Progress and Settings', async () => {
    p = await mountPhone();
    const nav = within(screen.getByRole('navigation'));
    expect(nav.getAllByRole('button').map((b) => b.textContent)).toEqual(['Focus', 'To-do', 'Progress', 'Settings']);
    act(() => p.controller.setTab('history'));
    expect(nav.getByRole('button', { name: 'Progress' }).getAttribute('aria-current')).toBe('page');
    act(() => p.controller.setTab('quotes'));
    expect(nav.getByRole('button', { name: 'Settings' }).getAttribute('aria-current')).toBe('page');
  });
});

describe('phone progress', () => {
  const records = () => [
    record({ startedAt: at(0, 9), cycleGoal: 'Grammar' }),
    record({ startedAt: at(0, 10), cycleGoal: 'Grammar' }),
    record({ startedAt: at(1, 9), cycleGoal: 'Thesis' }),
    record({ startedAt: at(1, 10), kind: 'shortBreak', actualSeconds: 300 }),
  ];

  it('shows today, the days before and the time per goal', async () => {
    p = await mountPhone(records());
    await p.tap('Progress');
    expect(within(screen.getByRole('region', { name: 'Today' })).getByText('50m')).toBeTruthy();
    expect(screen.getByText(/2 of 8 blocks today/)).toBeTruthy();
    expect(screen.getAllByTestId('bar')).toHaveLength(14);
    await p.tap('30 days');
    expect(screen.getAllByRole('listitem').map((x) => x.textContent)).toEqual(['Grammar50m', 'Thesis25m']);
    await p.tap('Today');
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
  });

  it('history is one line per day; a day opens to its sessions, where one can be deleted', async () => {
    p = await mountPhone(records());
    await p.tap('Progress');
    await p.tap('History');
    const days = screen.getAllByTestId('history-day');
    expect(days).toHaveLength(2);
    expect(document.querySelectorAll('.session')).toHaveLength(0);
    fireEvent.click(within(days[1]!).getByRole('button', { name: /Yesterday/ }));
    expect(within(days[1]!).getAllByRole('button', { name: 'Delete session' })).toHaveLength(2);
    fireEvent.click(within(days[1]!).getAllByRole('button', { name: 'Delete session' })[0]!);
    expect(p.store.getState().records.filter((r) => r.deleted)).toHaveLength(0); // asks first
    fireEvent.click(document.querySelector('.session .btn.danger')!);
    await waitFor(() => expect(document.querySelectorAll('.session')).toHaveLength(1));
  });

  it('history can be narrowed to one goal', async () => {
    p = await mountPhone(records());
    act(() => p.controller.setTab('history'));
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'Thesis' } });
    expect(screen.getAllByTestId('history-day')).toHaveLength(1);
  });

  it('says what to do when there is nothing yet', async () => {
    p = await mountPhone();
    await p.tap('Progress');
    expect(document.querySelector('.empty')).not.toBeNull();
    await p.tap('History');
    expect(document.querySelector('.empty')).not.toBeNull();
  });
});

describe('phone settings', () => {
  it('lists every part with what it is set to; a part opens and Back returns to the list', async () => {
    p = await mountPhone();
    await p.tap('Settings');
    expect(screen.getByRole('button', { name: /Rhythm.*25, 5 and 15 min/ })).toBeTruthy();
    for (const name of [/While you focus/, /Rhythm/, /Breaks/, /Signals/, /Appearance/, /Quotes/, /sync/i]) {
      await p.tap(name);
      expect(document.querySelector('.set-list'), String(name)).toBeNull();
      back();
      expect(document.querySelector('.set-list'), String(name)).not.toBeNull();
    }
    await p.tap(/Rhythm/);
    fireEvent.click(document.querySelector('.set-back')!);
    expect(document.querySelector('.set-list')).not.toBeNull();
  });

  it('silencing sends you to the system settings once and turns on after you allow it', async () => {
    p = await mountPhone();
    await p.tap('Settings');
    await p.tap(/While you focus/);
    const sw = () => screen.getByRole('switch', { name: 'Silence notifications' });
    expect(screen.getByText(/Android asks you to allow this once/)).toBeTruthy();
    await act(async () => void fireEvent.click(sw()));
    expect(p.env.calls).toContain('silence:settings');
    expect(sw().getAttribute('aria-checked')).toBe('false');
    p.env.silence.access = 'granted';
    await act(async () => void document.dispatchEvent(new Event('visibilitychange')));
    await waitFor(() => expect(sw().getAttribute('aria-checked')).toBe('true'));
  });

  it('laying down can be switched off, and breaks have their full-screen switch', async () => {
    p = await mountPhone();
    await p.tap('Settings');
    await p.tap(/While you focus/);
    await act(async () => void fireEvent.click(screen.getByRole('switch', { name: 'Lay it down to focus' })));
    await waitFor(() => expect(p.store.getState().settings.faceDownFocus).toBe(false));
    back();
    await p.tap(/Breaks/);
    await act(async () => void fireEvent.click(screen.getByRole('switch', { name: 'Full-screen breaks' })));
    await waitFor(() => expect(p.store.getState().settings.breakOverlayEnabled).toBe(false));
  });
});
