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

export function createPlatform(): Platform {
  if (!isTauri()) return createBrowserPlatform();
  return isAndroid() ? createAndroidPlatform() : createTauriPlatform();
}

export type { Platform } from './ports';
