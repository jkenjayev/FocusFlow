import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { IslandState } from '../core/island';
import { PopoverView } from './PopoverView';

afterEach(cleanup);

const NOW = 1_000_000;
const base: IslandState = {
  kind: 'focus', status: 'running', endsAt: NOW + 25_000, remainingMs: 0, plannedSeconds: 1500, theme: 'aurora', locked: false,
  sessionsToday: 3, goal: 8, skippedToday: 0, cycleDone: 2, cycleLength: 4, focusMinutesToday: 100, breaksTakenToday: 3, streakDays: 4,
  cycleGoal: '', blockGoal: '', quoteId: null, quoteLiked: false, nextEvent: null, calendarWarnMinutes: 10, music: null,
};
const view = (over: Partial<IslandState> = {}, onAction = vi.fn()) => {
  render(<PopoverView state={{ ...base, ...over }} now={NOW} onAction={onAction} />);
  return onAction;
};

describe('PopoverView', () => {
  it('shows phase, big countdown and the day summary', () => {
    view();
    expect(screen.getByText('Focus')).toBeTruthy();
    expect(screen.getByLabelText('Focus time left').textContent).toBe('00:25');
    expect(screen.getByText('1h 40m')).toBeTruthy();
    expect(screen.getByText('3/8')).toBeTruthy();
    expect(screen.getByText('4 days')).toBeTruthy();
    expect(screen.getByText('2 sessions')).toBeTruthy();
    expect(screen.getByRole('progressbar', { name: 'Daily goal' }).getAttribute('aria-valuenow')).toBe('38');
  });

  it('draws one dot per focus session plus the long-break pill', () => {
    view();
    expect(screen.getByLabelText('2 of 4 focus sessions done').querySelectorAll('i')).toHaveLength(5);
  });

  it('the round button toggles and is labelled for its state', () => {
    const onAction = view();
    fireEvent.click(screen.getByRole('button', { name: 'Pause' }));
    expect(onAction).toHaveBeenCalledWith('toggle');
    cleanup();
    view({ status: 'paused', endsAt: null, remainingMs: 60_000 });
    expect(screen.getByRole('button', { name: 'Resume' })).toBeTruthy();
    cleanup();
    view({ status: 'idle', endsAt: null, remainingMs: 1_500_000 });
    expect(screen.getByRole('button', { name: 'Start' })).toBeTruthy();
  });

  it('the ⋮ menu opens the app, settings, skips and quits, then closes', () => {
    const onAction = view();
    fireEvent.click(screen.getByRole('button', { name: 'More options' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Open FocusFlow' }));
    expect(screen.queryByRole('menu')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'More options' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Settings' }));
    fireEvent.click(screen.getByRole('button', { name: 'More options' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Abandon session' }));
    fireEvent.click(screen.getByRole('button', { name: 'More options' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Quit FocusFlow' }));
    expect(onAction.mock.calls.map((c) => c[0])).toEqual(['open', 'settings', 'skip', 'quit']);
  });

  it('toolbar buttons: close, redo cycle and open dashboard', () => {
    const onAction = view();
    fireEvent.click(screen.getByRole('button', { name: 'Redo cycle' }));
    fireEvent.click(screen.getByRole('button', { name: 'Open dashboard' }));
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(onAction.mock.calls.map((c) => c[0])).toEqual(['redo', 'dashboard', 'close']);
  });

  it('clicking the three dots pins the toolbar open and lists the same actions in the menu', () => {
    view();
    const tools = document.querySelector('.pop-tools') as HTMLElement;
    expect(tools.getAttribute('data-open')).toBe('false');
    fireEvent.click(screen.getByRole('button', { name: 'More options' }));
    expect(tools.getAttribute('data-open')).toBe('true');
    expect(screen.getByRole('menuitem', { name: 'Dashboard' })).toBeTruthy();
    expect(screen.getByRole('menuitem', { name: 'Redo cycle' })).toBeTruthy();
  });

  it('firm break: redo is hidden like skip, dashboard and close stay available', () => {
    view({ kind: 'shortBreak', locked: true });
    expect(screen.queryByRole('button', { name: 'Redo cycle' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Open dashboard' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Close' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'More options' }));
    expect(screen.queryByRole('menuitem', { name: 'Redo cycle' })).toBeNull();
  });

  it('flexible break: the menu offers Skip break', () => {
    view({ kind: 'shortBreak' });
    fireEvent.click(screen.getByRole('button', { name: 'More options' }));
    expect(screen.getByRole('menuitem', { name: 'Skip break' })).toBeTruthy();
  });

  it('firm break: no play button, no skip entry, a lock note instead', () => {
    view({ kind: 'longBreak', locked: true });
    expect(screen.queryByRole('button', { name: /Pause|Resume|Start/ })).toBeNull();
    expect(screen.getByText(/Firm break/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'More options' }));
    expect(screen.queryByRole('menuitem', { name: /Skip|Abandon/ })).toBeNull();
    expect(screen.getByRole('menuitem', { name: 'Quit FocusFlow' })).toBeTruthy();
  });

  it('highlights skipped breaks only when there are some', () => {
    view();
    expect(screen.queryByText('Breaks skipped')).toBeNull();
    cleanup();
    view({ skippedToday: 2 });
    expect(screen.getByText('Breaks skipped')).toBeTruthy();
    expect(screen.getByText('2')).toBeTruthy();
  });

  it('long break countdown wording', () => {
    view({ cycleDone: 3 });
    expect(screen.getByText('next break')).toBeTruthy();
    cleanup();
    view({ kind: 'longBreak' });
    expect(screen.getByText('now')).toBeTruthy();
  });

  it('shows the cycle goal and the block goal under the phase', () => {
    view({ cycleGoal: 'Focus on grammar', blockGoal: 'Dynamic programming exercises' });
    expect(screen.getByText('Dynamic programming exercises')).toBeTruthy();
    expect(screen.getByText('Focus on grammar')).toBeTruthy();
  });

  it('shows no goal block when there are no goals', () => {
    view();
    expect(document.querySelector('.pop-goals')).toBeNull();
  });

  it('shows the quote after a break with a heart that reports the like', () => {
    const onAction = view({ quoteId: 'q001', quoteLiked: false });
    expect(screen.getByText(/It is not that we have a short time to live/)).toBeTruthy();
    expect(screen.getByText('— Seneca')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Like this quote' }));
    expect(onAction).toHaveBeenCalledWith('like');
  });

  it('a liked quote shows the filled, pressed heart', () => {
    view({ quoteId: 'q001', quoteLiked: true });
    expect(screen.getByRole('button', { name: 'Remove from liked quotes' }).getAttribute('aria-pressed')).toBe('true');
  });

  it('an unknown quote id shows nothing instead of breaking', () => {
    view({ quoteId: 'q99999' });
    expect(document.querySelector('.pop-quote')).toBeNull();
  });

  it('the current focus step is marked (wide); the long-break marker is not current during focus', () => {
    view({ cycleDone: 2 });
    const dots = Array.from(screen.getByLabelText('2 of 4 focus sessions done').querySelectorAll('i'));
    expect(dots.map((d) => d.className)).toEqual(['done', 'done', 'now', '', 'long']);
  });

  it('during the long break the long-break marker becomes the current (wide) one', () => {
    view({ kind: 'longBreak', cycleDone: 4 });
    const dots = Array.from(screen.getByLabelText('4 of 4 focus sessions done').querySelectorAll('i'));
    expect(dots.at(-1)?.className).toBe('long now');
    expect(dots.slice(0, 4).every((d) => d.className === 'done')).toBe(true);
  });

  it('during a short break no focus step is current', () => {
    view({ kind: 'shortBreak', cycleDone: 1 });
    const dots = Array.from(screen.getByLabelText('1 of 4 focus sessions done').querySelectorAll('i'));
    expect(dots.some((d) => d.className === 'now')).toBe(false);
  });
});

describe('PopoverView calendar line', () => {
  const MIN = 60_000;
  const ev = (title: string, startMin: number) => ({ title, startsAt: NOW + startMin * MIN, endsAt: NOW + (startMin + 30) * MIN });

  it('shows nothing without an event', () => {
    view();
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('shows the next event and how long until it', () => {
    view({ nextEvent: ev('Standup', 45) });
    const line = screen.getByRole('status');
    expect(line.textContent).toContain('Standup');
    expect(line.textContent).toContain('in 45 min');
    expect(line.className).not.toContain('soon');
    expect(line.className).not.toContain('conflict');
  });

  it('highlights an event inside the warning window', () => {
    view({ nextEvent: ev('Standup', 8) });
    expect(screen.getByRole('status').className).toContain('soon');
  });

  it('warns when the running focus block would run into the event', () => {
    view({ endsAt: NOW + 25 * MIN, nextEvent: ev('Standup', 20) });
    const line = screen.getByRole('status');
    expect(line.className).toContain('conflict');
    expect(line.textContent).toContain('Focus runs into it');
  });

  it('does not warn during a break', () => {
    view({ kind: 'shortBreak', endsAt: NOW + 5 * MIN, nextEvent: ev('Standup', 3) });
    expect(screen.getByRole('status').textContent).not.toContain('Focus runs into it');
  });

  it('an idle focus block counts its full length', () => {
    view({ status: 'idle', endsAt: null, remainingMs: 25 * MIN, nextEvent: ev('Standup', 20) });
    expect(screen.getByRole('status').className).toContain('conflict');
  });

  it('hides an event that is already over', () => {
    view({ nextEvent: { title: 'Old', startsAt: NOW - 40 * MIN, endsAt: NOW - 10 * MIN } });
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('says "now" for an event in progress', () => {
    view({ nextEvent: { title: 'Workshop', startsAt: NOW - 5 * MIN, endsAt: NOW + 25 * MIN } });
    expect(screen.getByRole('status').textContent).toContain('now');
  });

  it('never warns ahead when the warning is off', () => {
    view({ calendarWarnMinutes: 0, nextEvent: ev('Standup', 3) });
    expect(screen.getByRole('status').className).not.toContain('soon');
  });
});

describe('PopoverView now playing', () => {
  it('shows nothing without music', () => {
    view();
    expect(screen.queryByRole('button', { name: /music/i })).toBeNull();
  });

  it('shows the title with animated bars and a pause button while playing', () => {
    const onAction = view({ music: { state: 'playing', title: 'Lofi Hip Hop Radio' } });
    expect(screen.getByText('Now playing')).toBeTruthy();
    expect(screen.getByText('Lofi Hip Hop Radio')).toBeTruthy();
    expect(document.querySelector('.eq')?.getAttribute('data-active')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Pause music' }));
    expect(onAction).toHaveBeenCalledWith('music');
  });

  it('offers resume when paused, with calm bars', () => {
    const onAction = view({ music: { state: 'paused', title: 'Rain' } });
    expect(screen.getByText('Paused')).toBeTruthy();
    expect(document.querySelector('.eq')?.getAttribute('data-active')).toBe('false');
    fireEvent.click(screen.getByRole('button', { name: 'Resume music' }));
    expect(onAction).toHaveBeenCalledWith('music');
  });

  it('says loading, and falls back to a generic name without a title', () => {
    view({ music: { state: 'loading', title: '' } });
    expect(screen.getByText('Loading…')).toBeTruthy();
    expect(screen.getByText('YouTube')).toBeTruthy();
  });

  it('renders a hostile title as plain text', () => {
    view({ music: { state: 'playing', title: '<img src=x onerror=alert(1)>' } });
    expect(screen.getByText('<img src=x onerror=alert(1)>')).toBeTruthy();
    expect(document.querySelector('.pop-music img')).toBeNull();
  });
});
