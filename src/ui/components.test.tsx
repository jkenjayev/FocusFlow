import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { BarChart, Stepper, TimerRing, Toggle } from './components';
import { ringSizeFor } from './FocusView';

afterEach(cleanup);

describe('TimerRing', () => {
  it('exposes progress as an accessible progressbar', () => {
    render(<TimerRing progress={0.25} color="red" label="Focus timer">00:10</TimerRing>);
    const bar = screen.getByRole('progressbar', { name: 'Focus timer' });
    expect(bar.getAttribute('aria-valuenow')).toBe('25');
    expect(screen.getByText('00:10')).toBeTruthy();
  });

  it('clamps progress into 0..100 and drives the arc length', () => {
    const { rerender } = render(<TimerRing progress={5} color="red" label="t" />);
    expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('100');
    expect(Number(screen.getByTestId('arc').getAttribute('stroke-dashoffset'))).toBeCloseTo(0);
    rerender(<TimerRing progress={-3} color="red" label="t" />);
    expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('0');
    const arc = screen.getByTestId('arc');
    expect(arc.getAttribute('stroke-dashoffset')).toBe(arc.getAttribute('stroke-dasharray'));
  });
});

describe('Stepper', () => {
  const setup = (value = 25, extra = {}) => {
    const onChange = vi.fn();
    render(<Stepper label="Focus minutes" value={value} min={1} max={180} step={5} onChange={onChange} {...extra} />);
    return onChange;
  };

  it('steps up and down by the step size', () => {
    const onChange = setup();
    fireEvent.click(screen.getByLabelText('Increase Focus minutes'));
    fireEvent.click(screen.getByLabelText('Decrease Focus minutes'));
    expect(onChange).toHaveBeenNthCalledWith(1, 30);
    expect(onChange).toHaveBeenNthCalledWith(2, 20);
  });

  it('disables the buttons at the limits', () => {
    setup(180);
    expect((screen.getByLabelText('Increase Focus minutes') as HTMLButtonElement).disabled).toBe(true);
    cleanup();
    setup(1);
    expect((screen.getByLabelText('Decrease Focus minutes') as HTMLButtonElement).disabled).toBe(true);
  });

  it('commits a typed value on blur, clamped to the range', () => {
    const onChange = setup();
    const input = screen.getByRole('textbox', { name: 'Focus minutes' });
    fireEvent.change(input, { target: { value: '9999' } });
    fireEvent.blur(input);
    expect(onChange).toHaveBeenCalledWith(180);
  });

  it('strips non-digits and reverts an empty entry', () => {
    const onChange = setup();
    const input = screen.getByRole('textbox', { name: 'Focus minutes' }) as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'a1b2' } });
    expect(input.value).toBe('12');
    fireEvent.change(input, { target: { value: '' } });
    fireEvent.blur(input);
    expect(input.value).toBe('25');
    expect(onChange).not.toHaveBeenCalled();
  });

  it('does not call onChange when the value is unchanged', () => {
    const onChange = setup();
    fireEvent.blur(screen.getByRole('textbox', { name: 'Focus minutes' }));
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe('Toggle', () => {
  it('reflects and flips its state', () => {
    const onChange = vi.fn();
    render(<Toggle label="Sound" checked={false} onChange={onChange} />);
    const sw = screen.getByRole('switch', { name: 'Sound' });
    expect(sw.getAttribute('aria-checked')).toBe('false');
    fireEvent.click(sw);
    expect(onChange).toHaveBeenCalledWith(true);
  });
});

describe('BarChart', () => {
  const data = [
    { label: 'a', value: 0, tooltip: 'a: none' },
    { label: 'b', value: 50, tooltip: 'b: 50' },
    { label: 'c', value: 100, tooltip: 'c: 100', highlight: true },
  ];

  it('draws one bar per data point with tooltips', () => {
    render(<BarChart data={data} color="blue" ariaLabel="chart" />);
    expect(screen.getByRole('img', { name: 'chart' })).toBeTruthy();
    expect(screen.getAllByTestId('bar')).toHaveLength(3);
    expect(screen.getByText('c: 100')).toBeTruthy();
  });

  it('scales bars to the maximum and gives empty days no height', () => {
    render(<BarChart data={data} color="blue" ariaLabel="chart" />);
    const h = screen.getAllByTestId('bar').map((b) => Number(b.getAttribute('height')));
    expect(h[0]).toBe(0);
    expect(h[2]!).toBeGreaterThan(h[1]!);
  });

  it('renders safely with no data', () => {
    render(<BarChart data={[]} color="blue" ariaLabel="empty" />);
    expect(screen.queryAllByTestId('bar')).toHaveLength(0);
  });
});

describe('ringSizeFor', () => {
  it('is full size on a desktop window', () => {
    expect(ringSizeFor(1200)).toBe(320);
    expect(ringSizeFor(700)).toBe(320);
  });
  it('is compact on phones so Start stays visible, and never below a usable minimum', () => {
    expect(ringSizeFor(412)).toBe(250);
    expect(ringSizeFor(360)).toBe(250);
    expect(ringSizeFor(320)).toBe(210);
    expect(ringSizeFor(200)).toBe(200);
  });
});
