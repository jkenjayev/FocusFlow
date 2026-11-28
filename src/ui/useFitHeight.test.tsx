import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { useFitHeight } from './useFitHeight';

let trigger: () => void = () => undefined;
let disconnected = 0;
let height = 400;

class FakeObserver {
  constructor(cb: () => void) {
    trigger = cb;
  }
  observe() {}
  disconnect() {
    disconnected += 1;
  }
}

function Probe({ active, report }: { active: boolean; report: (h: number) => void }) {
  useFitHeight('.card', active, report);
  return <div className="card" ref={(el) => { if (el) el.getBoundingClientRect = () => ({ height }) as DOMRect; }} />;
}

beforeEach(() => {
  height = 400;
  disconnected = 0;
  vi.stubGlobal('ResizeObserver', FakeObserver);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('useFitHeight', () => {
  it('reports the card height plus its margins, rounded up', () => {
    const report = vi.fn();
    height = 400.4;
    render(<Probe active report={report} />);
    expect(report).toHaveBeenCalledWith(413);
  });

  it('reports again only when the height changes (a quote card appears)', () => {
    const report = vi.fn();
    render(<Probe active report={report} />);
    trigger();
    expect(report).toHaveBeenCalledTimes(1);
    height = 520;
    trigger();
    expect(report).toHaveBeenCalledTimes(2);
    expect(report).toHaveBeenLastCalledWith(532);
  });

  it('does nothing while inactive or without ResizeObserver, and cleans up', () => {
    const report = vi.fn();
    render(<Probe active={false} report={report} />);
    expect(report).not.toHaveBeenCalled();
    cleanup();
    vi.stubGlobal('ResizeObserver', undefined);
    render(<Probe active report={report} />);
    expect(report).not.toHaveBeenCalled();
    cleanup();
    vi.stubGlobal('ResizeObserver', FakeObserver);
    render(<Probe active report={report} />);
    cleanup();
    expect(disconnected).toBe(1);
  });
});
