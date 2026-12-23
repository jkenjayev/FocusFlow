import { afterEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { mountPhone } from './phone/testPhone';

type Phone = Awaited<ReturnType<typeof mountPhone>>;
let p: Phone;

afterEach(async () => {
  cleanup();
  await new Promise((r) => setTimeout(r, 20)); // a closed page takes its history entry out a moment later
  await p.controller.idle();
  p.controller.dispose();
});

const root = () => document.querySelector('.m-focus') as HTMLElement;
const face = () => within(document.querySelector('.tank > .tank-face') as HTMLElement);
const level = () => Number((document.querySelector('.tank') as HTMLElement).style.getPropertyValue('--level'));
const tabBar = () => screen.queryByRole('navigation');

describe('phone focus screen', () => {
  it('before the start: the time, the block, a goal and both ways to start', async () => {
    p = await mountPhone();
    expect(screen.getByRole('timer', { name: 'Focus, 25:00' })).toBeTruthy();
    expect(face().getByText('Ready')).toBeTruthy();
    expect(face().getByText('Block 1 of 4')).toBeTruthy();
    expect(level()).toBe(0);
    expect(screen.getByLabelText('Goal for this block')).toBeTruthy();
    expect(screen.getByText('or lay the phone face down')).toBeTruthy();
    expect(tabBar()).not.toBeNull();
  });

  it('says nothing about laying it down when that is switched off', async () => {
    p = await mountPhone();
    await act(async () => p.controller.updateSettings({ faceDownFocus: false }));
    expect(screen.queryByText('or lay the phone face down')).toBeNull();
  });

  it('a running block fills the whole screen and drains; pausing brings the tab bar back', async () => {
    p = await mountPhone();
    await p.tap('Start');
    expect(root().dataset.status).toBe('running');
    expect(level()).toBe(1);
    expect(face().getByText(/^Ends at /)).toBeTruthy();
    expect(tabBar()).toBeNull();
    expect(screen.queryByLabelText('Goal for this block')).toBeNull();
    await p.pass(20);
    expect(level()).toBeCloseTo(0.2);
    await p.tap('Pause');
    expect(face().getByText('Paused')).toBeTruthy();
    expect(screen.getByText('Lay the phone face down to go on')).toBeTruthy();
    expect(tabBar()).not.toBeNull();
    await p.tap('Resume');
    expect(root().dataset.status).toBe('running');
  });

  it('nobody is trapped: the tab bar can be brought back while the block runs', async () => {
    p = await mountPhone();
    await p.tap('Start');
    await p.tap('Show the tab bar');
    expect(tabBar()).not.toBeNull();
    await p.tap('To-do');
    expect(p.store.getState().snapshot.status).toBe('running');
    expect(root()).toBeNull();
  });

  it('the copy of the clock inside the colour is hidden from screen readers', async () => {
    p = await mountPhone();
    expect(document.querySelector('.tank-fill')?.getAttribute('aria-hidden')).toBe('true');
    expect(screen.getAllByRole('timer')).toHaveLength(1);
  });

  it('the goal is saved when you leave the field, and an unchanged field saves nothing', async () => {
    p = await mountPhone();
    const field = screen.getByLabelText('Goal for this block');
    fireEvent.blur(field);
    expect(p.store.getState().snapshot.blockGoal).toBe('');
    fireEvent.change(field, { target: { value: 'Write chapter 2' } });
    fireEvent.blur(field);
    await waitFor(() => expect(p.store.getState().snapshot.blockGoal).toBe('Write chapter 2'));
    await p.tap('Start');
    expect(face().getByText('Write chapter 2')).toBeTruthy();
  });

  it('the focus sound is chosen in a sheet that Back closes', async () => {
    p = await mountPhone();
    await p.tap('Focus sound');
    await p.tap('Rain');
    expect(p.store.getState().settings.ambience).toBe('rain');
    fireEvent.change(screen.getByLabelText('Volume'), { target: { value: '80' } });
    await waitFor(() => expect(p.store.getState().settings.ambienceVolume).toBe(80));
    expect(screen.getByRole('dialog', { name: 'Focus sound' })).toBeTruthy();
    act(() => void window.dispatchEvent(new PopStateEvent('popstate')));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('phone breaks', () => {
  const toBreak = async () => {
    await p.tap('Start');
    await p.pass(25);
    await act(async () => p.controller.closeSummary());
  };

  it('a break fills up, guides the breathing and can be skipped', async () => {
    p = await mountPhone();
    await toBreak();
    expect(root().dataset.kind).toBe('shortBreak');
    expect(screen.getByText('Breathe out')).toBeTruthy();
    expect(await screen.findByText('Breathe in')).toBeTruthy();
    expect(tabBar()).toBeNull();
    await p.pass(4);
    expect(level()).toBeCloseTo(0.8);
    await p.tap(/Skip break/);
    expect(p.store.getState().snapshot.kind).toBe('focus');
  });

  it('without full-screen breaks the tab bar stays and there is no breathing guide', async () => {
    p = await mountPhone();
    await act(async () => p.controller.updateSettings({ breakOverlayEnabled: false }));
    await toBreak();
    expect(tabBar()).not.toBeNull();
    expect(document.querySelector('.breathing')).toBeNull();
  });

  it('a firm break hides pause, reset and skip and explains why', async () => {
    p = await mountPhone();
    await act(async () => p.controller.updateSettings({ breakMode: 'firm' }));
    await toBreak();
    expect(screen.getByText(/Firm break: step away/)).toBeTruthy();
    for (const name of ['Reset', /Skip break/, 'Pause']) expect(screen.queryByRole('button', { name })).toBeNull();
  });
});

describe('block summary', () => {
  it('shows what was done, ticks the to-do and frees the next goal; taking the tick back restores it', async () => {
    p = await mountPhone();
    p.controller.todos.add('Tenses');
    await act(async () => p.controller.setGoals({ blockGoal: 'Tenses' }));
    await p.tap('Start');
    await p.pass(25);
    const sheet = within(screen.getByRole('dialog', { name: /Tenses/ }));
    expect(sheet.getByText('1 of 8 blocks today')).toBeTruthy();
    const box = () => sheet.getByRole('checkbox', { name: /Tenses/ });
    fireEvent.click(box());
    expect(box().getAttribute('aria-checked')).toBe('true');
    expect(Object.values(p.store.getState().todos)[0]?.done).toBe(true);
    expect(p.store.getState().snapshot.blockGoal).toBe('');
    fireEvent.click(box());
    expect(Object.values(p.store.getState().todos)[0]?.done).toBe(false);
    expect(p.store.getState().snapshot.blockGoal).toBe('Tenses');
    await p.tap('Take my break');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('starts a break that waits, and needs no to-do or goal', async () => {
    p = await mountPhone();
    await act(async () => p.controller.updateSettings({ autoStartBreaks: false }));
    await p.tap('Start');
    await p.pass(25);
    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(p.store.getState().snapshot.status).toBe('idle');
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Start break' }));
    expect(p.store.getState().snapshot).toMatchObject({ kind: 'shortBreak', status: 'running' });
  });
});
