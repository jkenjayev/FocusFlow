import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const css = readFileSync('src/styles.css', 'utf8');

/** The block of rules for one selector (first match), enough to check what it animates. */
function rule(selector: string): string {
  const i = css.indexOf(`${selector} {`);
  return i < 0 ? '' : css.slice(i, css.indexOf('}', i));
}

describe('the break overlay opens smoothly', () => {
  it('fades in as a whole', () => {
    expect(css).toContain('.overlay { animation: overlay-fade');
    expect(css).toMatch(/@keyframes overlay-fade \{ from \{ opacity: 0; \} to \{ opacity: 1; \} \}/);
  });
  it('does not slide its content (that looked like scrolling down)', () => {
    expect(rule('.overlay .inner')).toContain('max-width: 640px');
    expect(rule('.overlay .inner')).not.toMatch(/animation/);
    const fade = css.slice(css.indexOf('@keyframes overlay-fade'), css.indexOf('@keyframes overlay-fade') + 120);
    expect(fade).not.toContain('translate');
  });
  it('has its own dark background colour behind the page', () => {
    expect(rule('.overlay-body')).toContain('#0b0b14');
  });
});

describe('the notch island appears and disappears softly', () => {
  it('fades in with a short delay and fades out when told to hide', () => {
    expect(css).toMatch(/\.island-fade \{ animation: fade-in [\d.]+s ease-out [\d.]+s both;/);
    expect(css).toContain(".island-fade[data-shown='false'] { opacity: 0;");
  });
  it('its panels fade instead of sliding', () => {
    expect(rule('.island .panel')).toContain('opacity');
    expect(rule('.island .panel')).not.toContain('rise');
    expect(rule('.island .music-row')).not.toContain('rise');
  });
  it('the shape grows and shrinks with a transition (the native window never resizes)', () => {
    expect(rule('.island')).toMatch(/transition: width [\d.]+s .*height [\d.]+s/);
    expect(css).toContain(".island[data-expanded='true'] { width: 440px; height: 204px; }");
    expect(css).toContain(".island[data-expanded='true'][data-music='true'] { height: 296px; }");
  });
  it('the panel fades in a moment after the shape starts and fades out quickly', () => {
    expect(rule('.island .panel')).toContain('opacity: 0');
    expect(css).toMatch(/\.island \.panel\.open \{ opacity: 1; transition: opacity [\d.]+s ease [\d.]+s; \}/);
  });
});
