import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import '../i18n/messages';
import { MusicProgress, SEEK_STEP, seekFraction, seekSeconds } from './MusicProgress';

afterEach(cleanup);

// jsdom has no PointerEvent, so fireEvent would drop clientX/button: use a MouseEvent in its place.
if (typeof window.PointerEvent === 'undefined') {
  class PointerEventShim extends MouseEvent {
    pointerId: number;
    constructor(type: string, init: MouseEventInit & { pointerId?: number } = {}) {
      super(type, init);
      this.pointerId = init.pointerId ?? 1;
    }
  }
  (window as any).PointerEvent = PointerEventShim;
}

/** jsdom has no layout: give the bar a 200 px wide box starting at x = 100. */
function sized() {
  const bar = document.querySelector('.music-bar') as HTMLElement;
  bar.getBoundingClientRect = () => ({ left: 100, width: 200, right: 300, top: 0, bottom: 4, height: 4, x: 100, y: 0, toJSON: () => ({}) });
  const slider = screen.getByRole('slider');
  (slider as any).setPointerCapture = vi.fn();
  return slider;
}

describe('seek maths', () => {
  it('turns a click position into a fraction of the bar, kept inside 0..1', () => {
    expect(seekFraction(200, 100, 200)).toBe(0.5);
    expect(seekFraction(50, 100, 200)).toBe(0);
    expect(seekFraction(999, 100, 200)).toBe(1);
    expect(seekFraction(150, 100, 0)).toBe(0);
  });
  it('picks a whole second, never the very end', () => {
    expect(seekSeconds(0.5, 600)).toBe(300);
    expect(seekSeconds(0, 600)).toBe(0);
    expect(seekSeconds(1, 600)).toBe(599);
    expect(seekSeconds(0.5, 0.4)).toBe(0);
  });
});

describe('MusicProgress', () => {
  it('without onSeek it is a plain progress bar (nothing to click)', () => {
    render(<MusicProgress position={30} duration={300} />);
    expect(screen.queryByRole('slider')).toBeNull();
    expect(screen.getByRole('progressbar')).toBeTruthy();
  });

  it('a live stream cannot be moved', () => {
    render(<MusicProgress position={30} duration={null} onSeek={vi.fn()} />);
    expect(screen.queryByRole('slider')).toBeNull();
    expect(screen.getByText('Live')).toBeTruthy();
  });

  it('clicking the bar jumps to that part of the video', () => {
    const onSeek = vi.fn();
    render(<MusicProgress position={10} duration={600} onSeek={onSeek} />);
    const s = sized();
    fireEvent.pointerDown(s, { clientX: 250, pointerId: 1, button: 0 });
    fireEvent.pointerUp(s, { clientX: 250, pointerId: 1 });
    expect(onSeek).toHaveBeenCalledTimes(1);
    expect(onSeek).toHaveBeenCalledWith(450); // three quarters of 600 s
    expect(screen.getByText('07:30')).toBeTruthy(); // the bar shows the chosen spot at once
  });

  it('dragging previews the spot and seeks once, where the drag ends', () => {
    const onSeek = vi.fn();
    render(<MusicProgress position={10} duration={600} onSeek={onSeek} />);
    const s = sized();
    fireEvent.pointerDown(s, { clientX: 100, pointerId: 1, button: 0 });
    fireEvent.pointerMove(s, { clientX: 200, pointerId: 1 });
    expect(onSeek).not.toHaveBeenCalled();
    expect(screen.getByText('05:00')).toBeTruthy();
    fireEvent.pointerMove(s, { clientX: 300, pointerId: 1 });
    fireEvent.pointerUp(s, { clientX: 300, pointerId: 1 });
    expect(onSeek).toHaveBeenCalledTimes(1);
    expect(onSeek).toHaveBeenCalledWith(599);
  });

  it('moving the pointer without pressing does nothing', () => {
    const onSeek = vi.fn();
    render(<MusicProgress position={10} duration={600} onSeek={onSeek} />);
    const s = sized();
    fireEvent.pointerMove(s, { clientX: 200, pointerId: 1 });
    fireEvent.pointerUp(s, { clientX: 200, pointerId: 1 });
    expect(onSeek).not.toHaveBeenCalled();
  });

  it('arrow keys move by a few seconds, Home and End go to the ends', () => {
    const onSeek = vi.fn();
    render(<MusicProgress position={100} duration={600} onSeek={onSeek} />);
    const s = screen.getByRole('slider');
    fireEvent.keyDown(s, { key: 'ArrowRight' });
    expect(onSeek).toHaveBeenLastCalledWith(100 + SEEK_STEP);
    fireEvent.keyDown(s, { key: 'ArrowLeft' });
    expect(onSeek).toHaveBeenLastCalledWith(100);
    fireEvent.keyDown(s, { key: 'Home' });
    expect(onSeek).toHaveBeenLastCalledWith(0);
    fireEvent.keyDown(s, { key: 'End' });
    expect(onSeek).toHaveBeenLastCalledWith(599);
    onSeek.mockClear();
    fireEvent.keyDown(s, { key: 'a' });
    expect(onSeek).not.toHaveBeenCalled();
  });

  it('goes back to the reported position once the page reports again', () => {
    vi.useFakeTimers();
    const { rerender } = render(<MusicProgress position={10} duration={600} onSeek={vi.fn()} />);
    const s = sized();
    fireEvent.pointerDown(s, { clientX: 200, pointerId: 1, button: 0 });
    fireEvent.pointerUp(s, { clientX: 200, pointerId: 1 });
    expect(screen.getByText('05:00')).toBeTruthy();
    vi.advanceTimersByTime(1600);
    rerender(<MusicProgress position={301} duration={600} onSeek={vi.fn()} />);
    expect(screen.getByText('05:01')).toBeTruthy();
    vi.useRealTimers();
  });

  it('exposes the position to assistive technology', () => {
    render(<MusicProgress position={65} duration={600} onSeek={vi.fn()} />);
    const s = screen.getByRole('slider');
    expect(s.getAttribute('aria-valuenow')).toBe('65');
    expect(s.getAttribute('aria-valuemax')).toBe('600');
  });
});
