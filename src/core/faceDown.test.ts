import { describe, expect, it } from 'vitest';
import { faceDownAction } from './faceDown';

describe('faceDownAction', () => {
  it.each([
    ['down', 'focus', 'idle', 'start'],
    ['down', 'focus', 'paused', 'start'],
    ['down', 'focus', 'running', null],
    ['up', 'focus', 'running', 'pause'],
    ['up', 'focus', 'paused', null],
    ['up', 'focus', 'idle', null],
    ['down', 'shortBreak', 'idle', null],
    ['up', 'shortBreak', 'running', null],
    ['up', 'longBreak', 'running', null],
  ] as const)('%s during %s (%s): %s', (posture, kind, status, action) => {
    expect(faceDownAction(posture, { kind, status })).toBe(action);
  });
});
