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

  it('fits its tabs on a 360 px phone: the page never grows with its tab bar', () => {
    expect(css).toMatch(/\.shell\.mobile\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\)/);
    const icon = Number(/\.shell\.mobile \.nav-item svg\s*\{[^}]*width:\s*(\d+)px/.exec(css)?.[1]);
    expect(icon * 6).toBeLessThanOrEqual(360 - 8);
  });

  it('keeps white text readable on the timer colour in every palette', () => {
    const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    const lum = (c: number[]) => c.map((v) => v / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((n, v, i) => n + v * [0.2126, 0.7152, 0.0722][i]!, 0);
    const mixes = Object.fromEntries([...css.matchAll(/^  --tank-(\w+): color-mix\(in srgb, var\(--\w+\) (\d+)%, #000\)/gm)].map((m) => [m[1], Number(m[2])]));
    const sunset = Number(/data-theme='sunset'\] \{ --tank-focus: color-mix\(in srgb, var\(--focus\) (\d+)%/.exec(css)![1]);
    // The two extra graphite blocks for dark mode do not change the timer colour (it is fixed there).
    expect(css).toMatch(/data-theme='graphite'\] \{ --tank-focus: #475569; --tank-short: #0f766e; --tank-long: #1d4ed8; \}/);
    const palettes = [...css.matchAll(/^  --focus: (#\w{6});[\s\S]*?--short: (#\w{6});[\s\S]*?--long: (#\w{6});/gm)];
    expect(palettes).toHaveLength(6);
    for (const [, focus, short, long] of palettes) {
      for (const [kind, hex] of Object.entries({ focus, short, long })) {
        const share = hex === '#ea580c' ? sunset : mixes[kind]!;
        const contrast = 1.05 / (lum(channels(hex!).map((v) => (v * share) / 100)) + 0.05);
        expect(contrast, `${kind} ${hex}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it('stacks the dashboard card pair on phones', () => {
    expect(css).toMatch(/\.shell\.mobile \.grid\.cols-2\.pair\s*\{[^}]*grid-template-columns:\s*1fr/);
  });
});

describe('transparent windows (notch island, menu-bar popover)', () => {
  it('never paints a background on <html> outside phones: it would fill the whole window', () => {
    const rules = [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)];
    const painted = rules
      .filter(([, , body]) => /(^|[;\s])background(-color|-image)?\s*:/.test(body!))
      .flatMap(([, selectors]) => selectors!.split(',').map((s) => s.trim()))
      .filter((s) => /^(html|:root)(\[[^\]]*\]|:not\([^)]*\))*$/.test(s));
    expect(painted).toEqual(["html[data-platform='mobile']"]);
  });

  it('clears the body of both windows', () => {
    expect(css).toMatch(/\.island-body\s*\{[^}]*background:\s*transparent !important/);
    expect(css).toMatch(/\.popover-body\s*\{[^}]*background:\s*transparent !important/);
  });
});
