import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

// Vitest runs from the project root.
const css = readFileSync('src/styles.css', 'utf8');

describe('History row styles', () => {
  it('styles only the detail line, never the block title inside the bold heading', () => {
    expect(css).toContain('.session .main > span');
    // A bare descendant rule would also match the .goal-title span inside <b> and shrink it.
    expect(css).not.toMatch(/\.session \.main span\s*\{/);
  });

  it('keeps the status chip on one line and lets long goals wrap', () => {
    expect(css).toMatch(/\.session \.chip\s*\{[^}]*white-space:\s*nowrap/);
    expect(css).toMatch(/\.session \.main b\s*\{[^}]*overflow-wrap:\s*anywhere/);
    expect(css).toMatch(/\.session \.main > span\s*\{[^}]*overflow-wrap:\s*anywhere/);
  });

  it('has a phone layout that puts the chip under the text', () => {
    expect(css).toMatch(/\.shell\.mobile \.session \.chip\s*\{[^}]*grid-row:\s*2/);
  });
});

describe('narrow screens', () => {
  it('lets page grid cells shrink so one wide child cannot push the page past the screen edge', () => {
    expect(css).toMatch(/\.page\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\)/);
    expect(css).toMatch(/\.grid > \*, \.page > \*\s*\{[^}]*min-width:\s*0/);
  });

  it('keeps segmented controls on one row on phones', () => {
    expect(css).toMatch(/\.shell\.mobile \.seg\s*\{[^}]*flex-wrap:\s*nowrap/);
  });

  it('puts a banner button on its own row instead of under the icon', () => {
    expect(css).toMatch(/\.health > button\s*\{[^}]*grid-column:\s*1 \/ -1/);
  });

  it('stacks the History filter label above its dropdown on phones', () => {
    expect(css).toMatch(/\.shell\.mobile \.filter-row\s*\{[^}]*flex-direction:\s*column/);
  });
});

describe('phone fixes from device testing', () => {
  it('turns blur off on phones (white patches on Android WebView) and uses solid cards', () => {
    expect(css).toMatch(/\.shell\.mobile, \.shell\.mobile \*\s*\{[^}]*backdrop-filter:\s*none !important/);
    expect(css).toMatch(/\.shell\.mobile \.card\s*\{[^}]*background:\s*var\(--surface-solid\)/);
  });

  it('never lets the phone page slide sideways', () => {
    expect(css).toMatch(/\.shell\.mobile \.content\s*\{[^}]*overflow-x:\s*hidden/);
    expect(css).toMatch(/\.m-focus\s*\{[^}]*overflow-x:\s*clip/);
  });

  it('fits six tabs on a 360 px phone: the page never grows with its tab bar', () => {
    expect(css).toMatch(/\.shell\.mobile\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\)/);
    const icon = Number(/\.shell\.mobile \.nav-item svg\s*\{[^}]*width:\s*(\d+)px/.exec(css)?.[1]);
    expect(icon * 6).toBeLessThanOrEqual(360 - 8);
  });

  it('stacks the dashboard card pair on phones', () => {
    expect(css).toMatch(/\.shell\.mobile \.grid\.cols-2\.pair\s*\{[^}]*grid-template-columns:\s*1fr/);
  });
});
