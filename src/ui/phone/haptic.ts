/** A short tick under the thumb. Silently does nothing where vibration is unavailable or refused. */
export function haptic(ms = 12): void {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') navigator.vibrate(ms);
  } catch {
    /* no vibration motor or blocked: fine */
  }
}
