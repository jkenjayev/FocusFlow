import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { BREAK_TIPS, OverlayView, overlayShouldAutoClose, parseOverlayParams, tipFor } from './OverlayView';

afterEach(cleanup);

describe('parseOverlayParams', () => {
  it('accepts a valid break', () => {
    expect(parseOverlayParams('?kind=shortBreak&endsAt=1700000000000&skip=1&next=Focus')).toEqual({ kind: 'shortBreak', endsAt: 1700000000000, allowSkip: true, theme: 'aurora', goal: '', cycle: '', quoteId: null, liked: false });
    expect(parseOverlayParams('?kind=longBreak&endsAt=5&skip=0')?.allowSkip).toBe(false);
  });

  it('reads a known theme and falls back for an unknown one', () => {
    expect(parseOverlayParams('?kind=shortBreak&endsAt=5&theme=ocean')?.theme).toBe('ocean');
    expect(parseOverlayParams('?kind=shortBreak&endsAt=5&theme=evil')?.theme).toBe('aurora');
    expect(parseOverlayParams('?kind=shortBreak&endsAt=5')?.theme).toBe('aurora');
  });

  it.each([[''], ['?kind=focus&endsAt=5'], ['?kind=shortBreak'], ['?kind=shortBreak&endsAt=abc'], ['?kind=shortBreak&endsAt=-5'], ['?kind=<script>&endsAt=5']])('rejects %s', (q) => {
    expect(parseOverlayParams(q)).toBeNull();
  });
});

describe('OverlayView', () => {
  const base = { kind: 'longBreak' as const, endsAt: 120_000, allowSkip: true, theme: 'aurora' as const, goal: '', cycle: '', quoteId: null, liked: false };

  it('shows the clock, break type and a tip', () => {
    render(<OverlayView params={base} clock="14:59" onSkip={() => undefined} />);
    expect(screen.getByText('14:59')).toBeTruthy();
    expect(screen.getByText('Long break')).toBeTruthy();
    expect(screen.getByText(tipFor(base.endsAt))).toBeTruthy();
  });

  it('offers skip only when allowed', () => {
    const onSkip = vi.fn();
    render(<OverlayView params={base} clock="01:00" onSkip={onSkip} />);
    fireEvent.click(screen.getByRole('button', { name: 'Skip break' }));
    expect(onSkip).toHaveBeenCalledTimes(1);
    cleanup();
    render(<OverlayView params={{ ...base, allowSkip: false }} clock="01:00" onSkip={onSkip} />);
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('firm mode: no skip button, and the hint says the break is firm', () => {
    render(<OverlayView params={{ ...base, allowSkip: false }} clock="05:00" onSkip={() => undefined} />);
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.getByText(/Firm break/)).toBeTruthy();
  });

  it('the Escape key never skips a break: only a mouse or trackpad click does', () => {
    const onSkip = vi.fn();
    render(<OverlayView params={base} clock="05:00" onSkip={onSkip} />);
    fireEvent.keyDown(window, { key: 'Escape' });
    fireEvent.keyDown(document.body, { key: 'Escape' });
    fireEvent.keyUp(window, { key: 'Escape' });
    expect(onSkip).not.toHaveBeenCalled();
    expect(screen.queryByText(/Esc/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Skip break' }));
    expect(onSkip).toHaveBeenCalledTimes(1);
  });

  it('warns that skipped breaks are counted', () => {
    render(<OverlayView params={base} clock="05:00" onSkip={() => undefined} />);
    expect(screen.getByText(/counted in your dashboard/)).toBeTruthy();
  });

  it('picks a stable tip from the list', () => {
    expect(BREAK_TIPS).toContain(tipFor(123456789));
    expect(tipFor(60_000)).toBe(tipFor(60_001));
  });

  it('break screen reminds you what you worked on and the cycle goal', () => {
    render(<OverlayView params={{ ...base, goal: 'Dynamic programming', cycle: 'Algorithms' }} clock="05:00" onSkip={() => undefined} />);
    expect(screen.getByText('Dynamic programming')).toBeTruthy();
    expect(screen.getByText('Algorithms')).toBeTruthy();
  });
});

describe('quote screen', () => {
  const quote = { kind: 'quote' as const, endsAt: 120_000, allowSkip: false, theme: 'aurora' as const, goal: 'Tenses', cycle: '', quoteId: 'q013', liked: false };

  it('parses a quote screen only with a known quote id', () => {
    expect(parseOverlayParams('?kind=quote&endsAt=5&quote=q013&liked=1&goal=Tenses')).toMatchObject({ kind: 'quote', quoteId: 'q013', liked: true, goal: 'Tenses' });
    expect(parseOverlayParams('?kind=quote&endsAt=5')).toBeNull();
    expect(parseOverlayParams('?kind=quote&endsAt=5&quote=q99999')).toBeNull();
    expect(parseOverlayParams('?kind=quote&endsAt=5&quote=evil')).toBeNull();
  });

  it('shows the quote, author and the next block goal', () => {
    render(<OverlayView params={quote} clock="" onSkip={() => undefined} />);
    expect(screen.getByText('Welcome back')).toBeTruthy();
    expect(screen.getByText(/We are what we repeatedly do/)).toBeTruthy();
    expect(screen.getByText('— Will Durant')).toBeTruthy();
    expect(screen.getByText('Tenses')).toBeTruthy();
  });

  it('heart toggles right away and tells the app; Start and Close call back; Esc does nothing', () => {
    const onLike = vi.fn();
    const onStart = vi.fn();
    const onClose = vi.fn();
    render(<OverlayView params={quote} clock="" onSkip={() => undefined} onLike={onLike} onStart={onStart} onClose={onClose} />);
    fireEvent.click(screen.getByRole('button', { name: 'Like this quote' }));
    expect(onLike).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Remove from liked quotes' }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Start focus' }));
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onStart).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('starts liked when the quote already is', () => {
    render(<OverlayView params={{ ...quote, liked: true }} clock="" onSkip={() => undefined} />);
    expect(screen.getByRole('button', { name: 'Remove from liked quotes' })).toBeTruthy();
  });
});

describe('overlayShouldAutoClose', () => {
  it('never closes the quote screen by itself, however long it stays open', () => {
    const q = { kind: 'quote' as const, endsAt: 1_000 };
    expect(overlayShouldAutoClose(q, 1_000)).toBe(false);
    expect(overlayShouldAutoClose(q, 1_000 + 12_000)).toBe(false);
    expect(overlayShouldAutoClose(q, 1_000 + 24 * 3_600_000)).toBe(false);
  });

  it('closes a break only well after its end, as a safety net', () => {
    const b = { kind: 'shortBreak' as const, endsAt: 1_000 };
    expect(overlayShouldAutoClose(b, 1_000)).toBe(false);
    expect(overlayShouldAutoClose(b, 1_000 + 15_000)).toBe(false);
    expect(overlayShouldAutoClose(b, 1_000 + 15_001)).toBe(true);
  });
});
