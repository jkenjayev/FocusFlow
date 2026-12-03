import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import '../i18n/messages';
import type { IslandState } from '../core/island';
import { ISLAND_OPEN_MAX, ISLAND_OPEN_MIN, IslandView, PANEL_LEAVE_MS, islandOpenHeight, islandSeconds } from './IslandView';

afterEach(cleanup);

const NOW = 1_000_000;
const base: IslandState = {
  kind: 'focus', status: 'running', endsAt: NOW + 754_000, remainingMs: 0, plannedSeconds: 1500, theme: 'aurora',
  locked: false, sessionsToday: 3, goal: 8, skippedToday: 0, cycleDone: 1, cycleLength: 4,
  focusMinutesToday: 75, breaksTakenToday: 2, streakDays: 3,
  cycleGoal: '', blockGoal: '', quoteId: null, quoteLiked: false, nextEvent: null, calendarWarnMinutes: 10, music: null, lang: 'en',
  week: { days: [0, 0, 0, 0, 0, 0, 0], minutes: 0, sessions: 0, skipped: 0, completion: 0 },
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

  it('expanded focus: "Start break" calls back with break', () => {
    const onAction = vi.fn();
    view({}, true, onAction);
    fireEvent.click(screen.getByRole('button', { name: 'Start break' }));
    expect(onAction).toHaveBeenCalledWith('break');
  });

  it('"Start break" is offered while paused, and not before focus started or during a break', () => {
    view({ status: 'paused', endsAt: null, remainingMs: 60_000 }, true);
    expect(screen.getByRole('button', { name: 'Start break' })).toBeTruthy();
    cleanup();
    view({ status: 'idle', endsAt: null, remainingMs: 1_500_000 }, true);
    expect(screen.queryByRole('button', { name: 'Start break' })).toBeNull();
    cleanup();
    view({ kind: 'shortBreak' }, true);
    expect(screen.queryByRole('button', { name: 'Start break' })).toBeNull();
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

  it('paused: the bar shows a pause icon beside the clock, not a text glyph that can wrap', () => {
    view({ status: 'paused', endsAt: null, remainingMs: 60_000 });
    expect(screen.getByTestId('paused-mark')).toBeTruthy();
    expect(screen.getByLabelText('Focus time left').textContent).toBe('01:00');
  });

  it('the bar clock carries no global class (a bare ".clock" is the 76px dashboard clock)', () => {
    view({ status: 'paused', endsAt: null, remainingMs: 60_000 });
    expect(screen.getByLabelText('Focus time left').querySelector('.clock')).toBeNull();
  });

  it('running: no pause icon in the bar', () => {
    view();
    expect(screen.queryByTestId('paused-mark')).toBeNull();
  });
});

describe('IslandView music', () => {
  it('during an ad: says so and shows no seek bar', () => {
    render(<IslandView state={{ ...base, music: { state: 'loading', title: 'Rain', position: null, duration: null, ad: true } }} now={NOW} shape="notch" expanded onAction={() => undefined} onSeek={() => undefined} />);
    expect(screen.getByText('Ad playing…')).toBeTruthy();
    expect(screen.queryByRole('slider')).toBeNull();
    expect(screen.queryByText('Loading…')).toBeNull();
  });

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

describe('IslandView translations', () => {
  it('English is the default when the state carries no language', () => {
    const { lang: _omit, ...noLang } = base;
    render(<IslandView state={noLang as IslandState} now={NOW} shape="notch" expanded onAction={() => undefined} />);
    expect(screen.getByRole('button', { name: 'Pause' })).toBeTruthy();
  });

  it('Russian: phase wings, time label, buttons and facts', () => {
    const onAction = vi.fn();
    view({ lang: 'ru', skippedToday: 1 }, true, onAction);
    expect(screen.getAllByText(/Фокус/).length).toBeGreaterThan(0);
    expect(screen.getByLabelText('Фокус: оставшееся время').textContent).toBe('12:34');
    fireEvent.click(screen.getByRole('button', { name: 'Пауза' }));
    fireEvent.click(screen.getByRole('button', { name: 'Прервать' }));
    expect(onAction.mock.calls).toEqual([['toggle'], ['skip']]);
    expect(screen.getByText('3/8 сегодня')).toBeTruthy();
    expect(screen.getByText('1 перерыв пропущен')).toBeTruthy();
  });

  it('Russian plural of skipped breaks: 2 / 5', () => {
    view({ lang: 'ru', skippedToday: 2 }, true);
    expect(screen.getByText('2 перерыва пропущено')).toBeTruthy();
    cleanup();
    view({ lang: 'ru', skippedToday: 5 }, true);
    expect(screen.getByText('5 перерывов пропущено')).toBeTruthy();
  });

  it('Uzbek: break buttons, firm note and facts', () => {
    view({ lang: 'uz', kind: 'longBreak', skippedToday: 3 }, true);
    expect(screen.getAllByText(/Uzoq tanaffus/).length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: 'Tanaffusni oʻtkazib yuborish' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Pauza' })).toBeTruthy();
    expect(screen.getByText('Bugun: 3/8')).toBeTruthy();
    expect(screen.getByText('3 tanaffus oʻtkazib yuborildi')).toBeTruthy();
    cleanup();
    view({ lang: 'uz', kind: 'shortBreak', locked: true }, true);
    expect(screen.getByText(/Qatʼiy tanaffus/)).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('the "Now playing" row and music buttons are translated', () => {
    view({ lang: 'ru', music: { state: 'playing', title: 'Lofi radio' } }, true);
    expect(screen.getByText('Сейчас играет')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Приостановить музыку' })).toBeTruthy();
    cleanup();
    view({ lang: 'uz', music: { state: 'playing', title: 'Lofi radio' } }, true);
    expect(screen.getByText('Hozir ijro etilmoqda')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Musiqani pauzaga qoʻyish' })).toBeTruthy();
    cleanup();
    view({ lang: 'ru', music: { state: 'loading', title: '' } }, true);
    expect(screen.getByText('Загрузка…')).toBeTruthy();
  });
});

describe('IslandView music progress and muted state', () => {
  const props = { now: NOW, shape: 'notch' as const };

  it('the open island shows the progress bar and times', () => {
    render(<IslandView state={{ ...base, music: { state: 'playing', title: 'Rain', position: 90, duration: 360 } }} {...props} expanded onAction={() => undefined} />);
    const bar = screen.getByRole('progressbar', { name: 'Video progress' });
    expect((bar.querySelector('i') as HTMLElement).style.width).toBe('25%');
    expect(screen.getByText('01:30')).toBeTruthy();
    expect(screen.getByText('06:00')).toBeTruthy();
  });

  it('says the sound is off and stops the dancing bars in the collapsed pill too', () => {
    const { rerender } = render(<IslandView state={{ ...base, music: { state: 'playing', title: 'Rain', silent: true } }} {...props} expanded={false} onAction={() => undefined} />);
    expect(document.querySelector('.bar .eq')).toBeNull(); // the status dot, not dancing bars
    rerender(<IslandView state={{ ...base, music: { state: 'playing', title: 'Rain', silent: true } }} {...props} expanded onAction={() => undefined} />);
    expect(screen.getByText('Sound is off')).toBeTruthy();
    expect(document.querySelector('.music-row .eq')?.getAttribute('data-active')).toBe('false');
  });

  it('a live stream shows Live', () => {
    render(<IslandView state={{ ...base, music: { state: 'playing', title: 'Radio', position: 120 } }} {...props} expanded onAction={() => undefined} />);
    expect(screen.getByText('Live')).toBeTruthy();
    expect(screen.queryByRole('progressbar', { name: 'Video progress' })).toBeNull();
  });

  it('the music progress bar seeks only when the window gives it a seek handler', () => {
    const music = { state: 'playing', title: 'Rain', silent: false, position: 10, duration: 600 } as unknown as IslandState['music'];
    const { unmount } = render(<IslandView state={{ ...base, music }} now={NOW} shape="notch" expanded onAction={vi.fn()} />);
    expect(screen.queryByRole('slider')).toBeNull();
    unmount();
    render(<IslandView state={{ ...base, music }} now={NOW} shape="notch" expanded onAction={vi.fn()} onSeek={vi.fn()} />);
    expect(screen.getByRole('slider')).toBeTruthy();
  });

  it('keeps the panel on screen while the shape shrinks, hides it from assistive tech while it fades, then removes it', () => {
    vi.useFakeTimers();
    const { container, rerender } = render(<IslandView state={base} now={NOW} shape="notch" expanded onAction={vi.fn()} />);
    expect(container.querySelector('.panel')?.className).toContain('open');
    rerender(<IslandView state={base} now={NOW} shape="notch" expanded={false} onAction={vi.fn()} />);
    const panel = container.querySelector('.panel');
    expect(panel).not.toBeNull(); // still there: it fades out while the shape shrinks
    expect(panel?.className).not.toContain('open');
    expect(panel?.getAttribute('aria-hidden')).toBe('true');
    act(() => { vi.advanceTimersByTime(PANEL_LEAVE_MS + 20); });
    expect(container.querySelector('.panel')).toBeNull();
    vi.useRealTimers();
  });

  it('opening mounts the panel and fades it in on the next frame, not in a single cut', () => {
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'setTimeout', 'clearTimeout'] });
    const { container, rerender } = render(<IslandView state={base} now={NOW} shape="notch" expanded={false} onAction={vi.fn()} />);
    expect(container.querySelector('.panel')).toBeNull();
    rerender(<IslandView state={base} now={NOW} shape="notch" expanded onAction={vi.fn()} />);
    expect(container.querySelector('.panel')?.className).not.toContain('open'); // mounted, opacity 0
    act(() => { vi.advanceTimersByTime(40); });
    expect(container.querySelector('.panel')?.className).toContain('open'); // now it fades in
    vi.useRealTimers();
  });

  it('sets the shape attributes the stylesheet animates (open, and taller with music)', () => {
    const music = { state: 'playing', title: 'Rain', silent: false } as unknown as IslandState['music'];
    const { container, rerender } = render(<IslandView state={base} now={NOW} shape="notch" expanded={false} onAction={vi.fn()} />);
    const el = () => container.querySelector('.island') as HTMLElement;
    expect(el().getAttribute('data-expanded')).toBe('false');
    expect(el().getAttribute('data-music')).toBeNull();
    rerender(<IslandView state={{ ...base, music }} now={NOW} shape="notch" expanded onAction={vi.fn()} />);
    expect(el().getAttribute('data-expanded')).toBe('true');
    expect(el().getAttribute('data-music')).toBe('true');
  });

  it('the opened island has a Settings button, but not during a firm break (it could undo the lock)', () => {
    const onAction = vi.fn();
    const { unmount } = render(<IslandView state={base} now={NOW} shape="notch" expanded onAction={onAction} />);
    fireEvent.click(screen.getByLabelText('Settings'));
    expect(onAction).toHaveBeenCalledWith('settings');
    unmount();
    render(<IslandView state={{ ...base, locked: true }} now={NOW} shape="notch" expanded onAction={vi.fn()} />);
    expect(screen.queryByLabelText('Settings')).toBeNull();
  });

  it('the collapsed island has no buttons', () => {
    render(<IslandView state={base} now={NOW} shape="notch" expanded={false} onAction={vi.fn()} />);
    expect(screen.queryByLabelText('Settings')).toBeNull();
  });

  it('the open height is the bar plus the panel, kept within the window', () => {
    expect(islandOpenHeight(197)).toBe(235);
    expect(islandOpenHeight(100)).toBe(ISLAND_OPEN_MIN);
    expect(islandOpenHeight(900)).toBe(ISLAND_OPEN_MAX);
    expect(islandOpenHeight(Number.NaN)).toBe(ISLAND_OPEN_MIN);
    expect(islandOpenHeight(0)).toBe(ISLAND_OPEN_MIN);
  });

  describe('fitting the open shape to its panel', () => {
    let observed: (() => void) | null = null;
    let panelHeight = 0;
    const realRO = globalThis.ResizeObserver;
    const realRect = HTMLElement.prototype.getBoundingClientRect;
    beforeEach(() => {
      observed = null;
      panelHeight = 197;
      globalThis.ResizeObserver = class {
        constructor(cb: () => void) { observed = cb; }
        observe() {}
        disconnect() {}
        unobserve() {}
      } as unknown as typeof ResizeObserver;
      HTMLElement.prototype.getBoundingClientRect = function () {
        const h = this.classList.contains('panel') ? panelHeight : 0;
        return { height: h, width: 0, top: 0, left: 0, right: 0, bottom: h, x: 0, y: 0, toJSON: () => ({}) } as DOMRect;
      };
    });
    afterEach(() => {
      globalThis.ResizeObserver = realRO;
      HTMLElement.prototype.getBoundingClientRect = realRect;
    });

    it('sizes the open shape to the panel and reports the height once per change', () => {
      const onFit = vi.fn();
      const { container } = render(<IslandView state={{ ...base, blockGoal: 'Write the report' }} now={NOW} shape="notch" expanded onAction={vi.fn()} onFit={onFit} />);
      const island = container.querySelector('.island') as HTMLElement;
      expect(island.style.height).toBe('235px');
      expect(onFit.mock.calls).toEqual([[235]]);
      act(() => observed?.());
      expect(onFit).toHaveBeenCalledTimes(1);
      panelHeight = 290;
      act(() => observed?.());
      expect(island.style.height).toBe('328px');
      expect(onFit.mock.calls).toEqual([[235], [328]]);
    });

    it('a closed island keeps the stylesheet height', () => {
      const { container } = render(<IslandView state={base} now={NOW} shape="notch" expanded={false} onAction={vi.fn()} onFit={vi.fn()} />);
      expect((container.querySelector('.island') as HTMLElement).style.height).toBe('');
    });
  });
});
