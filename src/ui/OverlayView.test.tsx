import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import '../i18n/messages';
import { authorOf, quoteById, quoteText } from '../core/quotes';
import { catalogOf } from '../i18n';
import { BREAK_TIPS, OverlayView, overlayShouldAutoClose, parseOverlayParams, tipFor } from './OverlayView';

afterEach(cleanup);

describe('parseOverlayParams', () => {
  it('accepts a valid break', () => {
    expect(parseOverlayParams('?kind=shortBreak&endsAt=1700000000000&skip=1&next=Focus')).toEqual({ kind: 'shortBreak', endsAt: 1700000000000, allowSkip: true, theme: 'aurora', lang: 'en', goal: '', cycle: '', quoteId: null, liked: false });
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

describe('overlay language', () => {
  it('reads the language the app passed, and falls back to English', () => {
    expect(parseOverlayParams('?kind=shortBreak&endsAt=5&lang=ru')?.lang).toBe('ru');
    expect(parseOverlayParams('?kind=shortBreak&endsAt=5&lang=uz')?.lang).toBe('uz');
    for (const bad of ['', 'de', 'RU', 'ru;x']) expect(parseOverlayParams(`?kind=shortBreak&endsAt=5&lang=${bad}`)?.lang, bad).toBe('en');
    expect(parseOverlayParams('?kind=shortBreak&endsAt=5')?.lang).toBe('en');
  });
});

describe('OverlayView', () => {
  const base = { kind: 'longBreak' as const, endsAt: 120_000, allowSkip: true, theme: 'aurora' as const, lang: 'en' as const, goal: '', cycle: '', quoteId: null, liked: false };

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
  const quote = { kind: 'quote' as const, endsAt: 120_000, allowSkip: false, theme: 'aurora' as const, lang: 'en' as const, goal: 'Tenses', cycle: '', quoteId: 'q013', liked: false };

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

describe('OverlayView translations', () => {
  const brk = { kind: 'longBreak' as const, endsAt: 120_000, allowSkip: true, theme: 'aurora' as const, goal: '', cycle: '', quoteId: null, liked: false };
  const quote = { kind: 'quote' as const, endsAt: 120_000, allowSkip: false, theme: 'aurora' as const, goal: 'Tenses', cycle: '', quoteId: 'q013', liked: false };

  it('the English tips in the catalog are exactly BREAK_TIPS, in order', () => {
    BREAK_TIPS.forEach((tip, i) => expect(catalogOf('en')[`windows.tip.${i + 1}`]).toBe(tip));
    expect(Object.keys(catalogOf('en')).filter((k) => k.startsWith('windows.tip.'))).toHaveLength(BREAK_TIPS.length);
  });

  it('tipFor picks the same tip index in every language', () => {
    for (const endsAt of [0, 60_000, 123_456_789, 1_700_000_000_000]) {
      const i = BREAK_TIPS.indexOf(tipFor(endsAt));
      expect(i).toBeGreaterThanOrEqual(0);
      expect(tipFor(endsAt, 'ru')).toBe(catalogOf('ru')[`windows.tip.${i + 1}`]);
      expect(tipFor(endsAt, 'uz')).toBe(catalogOf('uz')[`windows.tip.${i + 1}`]);
      expect(tipFor(endsAt, 'ru')).not.toBe(tipFor(endsAt));
    }
  });

  it('Russian break screen: type, tip, skip button, hint and goals', () => {
    render(<OverlayView params={{ ...brk, lang: 'ru', goal: 'Графы', cycle: 'Алгоритмы' }} clock="05:00" onSkip={() => undefined} />);
    expect(screen.getByText('Длинный перерыв')).toBeTruthy();
    expect(screen.getByText(tipFor(brk.endsAt, 'ru'))).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Пропустить перерыв' })).toBeTruthy();
    expect(screen.getByText(/учитываются на панели/)).toBeTruthy();
    expect(screen.getByText('Вы работали над')).toBeTruthy();
    expect(screen.getByText('Цель цикла')).toBeTruthy();
    expect(screen.queryByText('Skip break')).toBeNull();
  });

  it('Uzbek break screen: type, tip, skip button and hint', () => {
    render(<OverlayView params={{ ...brk, kind: 'shortBreak', lang: 'uz' }} clock="05:00" onSkip={() => undefined} />);
    expect(screen.getByText('Qisqa tanaffus')).toBeTruthy();
    expect(screen.getByText(tipFor(brk.endsAt, 'uz'))).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Tanaffusni oʻtkazib yuborish' })).toBeTruthy();
    expect(screen.getByText(/hisobga olinadi/)).toBeTruthy();
  });

  it('firm break hint is translated and still has no button', () => {
    render(<OverlayView params={{ ...brk, allowSkip: false, lang: 'ru' }} clock="05:00" onSkip={() => undefined} />);
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.getByText(/Строгий перерыв/)).toBeTruthy();
    cleanup();
    render(<OverlayView params={{ ...brk, allowSkip: false, lang: 'uz' }} clock="05:00" onSkip={() => undefined} />);
    expect(screen.getByText(/Qatʼiy tanaffus/)).toBeTruthy();
  });

  it('Russian quote screen: welcome, quote in Russian, buttons', () => {
    const onLike = vi.fn();
    const onStart = vi.fn();
    const onClose = vi.fn();
    render(<OverlayView params={{ ...quote, lang: 'ru' }} clock="" onSkip={() => undefined} onLike={onLike} onStart={onStart} onClose={onClose} />);
    const q = quoteById('q013')!;
    expect(screen.getByText('С возвращением')).toBeTruthy();
    expect(screen.getByText(`“${quoteText(q, 'ru')}”`)).toBeTruthy();
    expect(screen.getByText(`— ${authorOf(q, 'ru')}`)).toBeTruthy();
    expect(screen.getByText('Следующий блок')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Добавить цитату в избранное' }));
    expect(onLike).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Убрать из избранных цитат' }).textContent).toContain('В избранном');
    fireEvent.click(screen.getByRole('button', { name: 'Начать фокус' }));
    fireEvent.click(screen.getByRole('button', { name: 'Закрыть' }));
    expect(onStart).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('Uzbek quote screen buttons', () => {
    render(<OverlayView params={{ ...quote, lang: 'uz' }} clock="" onSkip={() => undefined} />);
    const q = quoteById('q013')!;
    expect(screen.getByText('Yana xush kelibsiz')).toBeTruthy();
    expect(screen.getByText(`“${quoteText(q, 'uz')}”`)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Iqtibosni sevimlilarga qoʻshish' }).textContent).toContain('Sevimlilarga');
    expect(screen.getByRole('button', { name: 'Fokusni boshlash' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Yopish' })).toBeTruthy();
    expect(screen.getByText('Keyingi blok')).toBeTruthy();
  });
});
