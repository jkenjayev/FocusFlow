import { createAndroidPlatform } from './android';
import { createBrowserPlatform } from './browser';
import type { Platform } from './ports';
import { createTauriPlatform } from './tauri';

export function isTauri(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

export function isAndroid(): boolean {
  return typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent);
}

/** iPhone, iPod, or an iPad (iPadOS reports itself as a Mac with a touch screen). */
export function isIOS(nav: { userAgent: string; maxTouchPoints?: number } | undefined = typeof navigator === 'undefined' ? undefined : navigator): boolean {
  if (!nav) return false;
  return /iPhone|iPad|iPod/i.test(nav.userAgent) || (/Macintosh/i.test(nav.userAgent) && (nav.maxTouchPoints ?? 0) > 1);
}

export function createPlatform(): Platform {
  if (!isTauri()) return createBrowserPlatform();
  if (isAndroid()) return createAndroidPlatform('android');
  if (isIOS()) return createAndroidPlatform('ios');
  return createTauriPlatform();
}

export type { Platform } from './ports';
