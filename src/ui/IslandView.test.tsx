import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { IslandState } from '../core/island';
import { IslandView, islandSeconds } from './IslandView';

afterEach(cleanup);

const NOW = 1_000_000;
const base: IslandState = {
  kind: 'focus', status: 'running', endsAt: NOW + 754_000, remainingMs: 0, plannedSeconds: 1500, theme: 'aurora',
  locked: false, sessionsToday: 3, goal: 8, skippedToday: 0, cycleDone: 1, cycleLength: 4,
  focusMinutesToday: 75, breaksTakenToday: 2, streakDays: 3,
  cycleGoal: '', blockGoal: '', quoteId: null, quoteLiked: false, nextEvent: null, calendarWarnMinutes: 10, music: null,
};
const view = (over: Partial<IslandState> = {}, expanded = false, onAction = vi.fn()) =>
  render(<IslandView state={{ ...base, ...over }} now={NOW} shape="notch" expanded={expanded} onAction={onAction} />);

describe('IslandView', () => {
  it('collapsed: phase on one wing and the countdown on the other', () => {
    view();
    expect(screen.getByText('Focus')).toBeTruthy();
    expect(screen.getByLabelText('Focus time left').textContent).toBe('12:34');
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('counts down from the end time, and shows the stored time when paused', () => {
    expect(islandSeconds(base, NOW + 4000)).toBe(750);
    expect(islandSeconds({ ...base, status: 'paused', endsAt: null, remainingMs: 90_000 }, NOW)).toBe(90);
    expect(islandSeconds(base, NOW + 10_000_000)).toBe(0);
  });

  it('expanded: controls call back with toggle and skip', () => {
    const onAction = vi.fn();
    view({}, true, onAction);
    fireEvent.click(screen.getByRole('button', { name: 'Pause' }));
    fireEvent.click(screen.getByRole('button', { name: 'Abandon' }));
    expect(onAction.mock.calls).toEqual([['toggle'], ['skip']]);
    expect(screen.getByText('3/8 today')).toBeTruthy();
  });

  it('firm break: no buttons at all, just a note', () => {
    view({ kind: 'shortBreak', locked: true }, true);
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.getByText(/Firm break/)).toBeTruthy();
  });

  it('a flexible break offers "Skip break"', () => {
    view({ kind: 'longBreak' }, true);
    expect(screen.getByRole('button', { name: 'Skip break' })).toBeTruthy();
  });

  it('highlights skipped breaks today', () => {
    view({ skippedToday: 2 }, true);
    expect(screen.getByText('2 breaks skipped')).toBeTruthy();
  });

  it('shows the block goal (or the cycle goal) in the expanded island', () => {
    view({ blockGoal: 'Dynamic programming', cycleGoal: 'Algorithms' }, true);
    expect(screen.getByText('Dynamic programming')).toBeTruthy();
    cleanup();
    view({ blockGoal: '', cycleGoal: 'Algorithms' }, true);
    expect(screen.getByText('Algorithms')).toBeTruthy();
    cleanup();
    view({}, true);
    expect(document.querySelector('.island-goal')).toBeNull();
  });

  it('shows Resume when paused and a pause marker', () => {
    view({ status: 'paused', endsAt: null, remainingMs: 60_000 }, true);
    expect(screen.getByRole('button', { name: 'Resume' })).toBeTruthy();
  });
});

describe('IslandView music', () => {
  const props = { now: NOW, shape: 'notch' as const };

  it('swaps the status dot for dancing bars while music plays', () => {
    render(<IslandView state={{ ...base, music: { state: 'playing', title: 'Rain' } }} {...props} expanded={false} onAction={() => undefined} />);
    expect(document.querySelector('.bar .eq')?.getAttribute('data-active')).toBe('true');
    expect(document.querySelector('.bar .pulse')).toBeNull();
  });

  it('keeps the dot when there is no music or it is paused', () => {
    render(<IslandView state={{ ...base, music: { state: 'paused', title: 'Rain' } }} {...props} expanded={false} onAction={() => undefined} />);
    expect(document.querySelector('.bar .pulse')).not.toBeNull();
    expect(document.querySelector('.bar .eq')).toBeNull();
  });

  it('the open island shows the track and a pause/resume button', () => {
    const onAction = vi.fn();
    const { rerender } = render(<IslandView state={{ ...base, music: { state: 'playing', title: 'Lofi radio' } }} {...props} expanded onAction={onAction} />);
    expect(screen.getByText('Lofi radio')).toBeTruthy();
    expect(screen.getByText('Now playing')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Pause music' }));
    expect(onAction).toHaveBeenCalledWith('music');
    rerender(<IslandView state={{ ...base, music: { state: 'paused', title: 'Lofi radio' } }} {...props} expanded onAction={onAction} />);
    expect(screen.getByText('Paused')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Resume music' }));
    expect(onAction).toHaveBeenLastCalledWith('music');
  });

  it('shows no music row without music', () => {
    render(<IslandView state={base} {...props} expanded onAction={() => undefined} />);
    expect(screen.queryByRole('button', { name: /music/i })).toBeNull();
  });
});
