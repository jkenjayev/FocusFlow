import { describe, expect, it } from 'vitest';
import { ScrollMemory } from './scrollMemory';

describe('ScrollMemory', () => {
  it('a page nobody scrolled starts at the top', () => {
    expect(new ScrollMemory<string>().positionFor('settings')).toBe(0);
  });

  it('keeps each page position separate', () => {
    const m = new ScrollMemory<string>();
    m.save('settings', 840);
    m.save('history', 120);
    expect(m.positionFor('settings')).toBe(840);
    expect(m.positionFor('history')).toBe(120);
    expect(m.positionFor('dashboard')).toBe(0);
  });

  it('rounds, and never stores a negative or invalid position', () => {
    const m = new ScrollMemory<string>();
    m.save('a', 10.6);
    m.save('b', -40);
    m.save('c', Number.NaN);
    expect(m.positionFor('a')).toBe(11);
    expect(m.positionFor('b')).toBe(0);
    expect(m.positionFor('c')).toBe(0);
  });
});
