import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeClock } from '../core/testUtils';
import { extractShared } from '../core/settings';
import { getActiveLanguage, setActiveLanguage } from '../i18n';
import { settingsNote, settingsNotePath } from '../sync/obsidianNote';
import { createAppStore } from '../state/appStore';
import { AppController } from './controller';
import { fakePlatform, type FakeEnv } from './testPlatform';

const MIN = 60_000;
let env: FakeEnv;
let clock: FakeClock;
let c: AppController;
let store: ReturnType<typeof createAppStore>;

async function boot(): Promise<AppController> {
  store = createAppStore();
  return AppController.create(env.platform, store, clock);
}

beforeEach(async () => {
  setActiveLanguage('en');
  env = fakePlatform();
  clock = new FakeClock();
  c = await boot();
  await c.createProfile('Me');
});

afterEach(async () => {
  vi.restoreAllMocks();
  await c.idle();
  c.dispose();
  setActiveLanguage('en');
});

describe('app language', () => {
  it('starts on "system", which is English here', () => {
    expect(store.getState().settings.language).toBe('system');
    expect(getActiveLanguage()).toBe('en');
  });

  it('"system" follows the device language', async () => {
    vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['uz-UZ', 'ru-RU']);
    await c.updateSettings({ language: 'system', focusMinutes: 26 }); // any save re-reads the device language
    expect(getActiveLanguage()).toBe('uz');
  });

  it('choosing a language applies it at once to the app, the popover/island summary and the tray menu', async () => {
    await c.updateSettings({ language: 'ru' });
    expect(getActiveLanguage()).toBe('ru');
    expect(env.islandStates.at(-1)?.lang).toBe('ru');
    expect(env.trayLanguages.at(-1)).toBe('ru');
    await c.updateSettings({ language: 'uz' });
    expect(env.islandStates.at(-1)?.lang).toBe('uz');
    expect(env.trayLanguages.at(-1)).toBe('uz');
  });

  it('tells the tray menu once per change, not on every save', async () => {
    await c.updateSettings({ language: 'ru' });
    const n = env.trayLanguages.length;
    await c.updateSettings({ focusMinutes: 30 });
    await c.updateSettings({ language: 'ru' });
    expect(env.trayLanguages.length).toBe(n);
  });

  it('is a shared setting: it is what Notion and Obsidian carry, and it is saved', async () => {
    await c.updateSettings({ language: 'uz' });
    expect(extractShared(store.getState().settings).language).toBe('uz');
    expect(c['local'].snapshot.shared.value.language).toBe('uz');
    expect(c['local'].snapshot.shared.dirty).toBe(true);
  });

  it('is remembered after a restart', async () => {
    await c.updateSettings({ language: 'ru' });
    await c.idle();
    c.dispose();
    setActiveLanguage('en');
    c = await boot();
    expect(store.getState().settings.language).toBe('ru');
    expect(getActiveLanguage()).toBe('ru');
    expect(env.trayLanguages.at(-1)).toBe('ru');
  });

  it('the break screen is told the language, because it is a separate window', async () => {
    await c.updateSettings({ language: 'ru' });
    c.start();
    clock.advance(25 * MIN);
    c.tick();
    await c.idle();
    expect(env.overlays[0]).toMatchObject({ kind: 'shortBreak', lang: 'ru' });
    clock.advance(5 * MIN);
    c.tick();
    await c.idle();
    expect(env.overlays.at(-1)).toMatchObject({ kind: 'quote', lang: 'ru' });
  });

  it('a language chosen in the Obsidian vault is adopted by the app and queued for Notion', async () => {
    await c.updateSettings({ obsidianEnabled: true, obsidianVaultPath: '/Users/me/Vault' });
    await c.syncObsidian(); // let the sync that switching Obsidian on started finish first
    await c.idle();
    // Settings are stamped with the real clock, so the note must be newer than that.
    const later = Date.now() + 10 * MIN;
    env.vault.files.set(settingsNotePath('FocusFlow'), { content: settingsNote('uz', later), modifiedMs: later });
    await c.syncObsidian();
    await c.idle();
    expect(store.getState().settings.language).toBe('uz');
    expect(getActiveLanguage()).toBe('uz');
    expect(c['local'].snapshot.shared.dirty).toBe(true);
  });

  it('the app language is written into the vault for other devices', async () => {
    await c.updateSettings({ language: 'ru', obsidianEnabled: true, obsidianVaultPath: '/Users/me/Vault' });
    await c.syncObsidian();
    await c.idle();
    expect(env.vault.files.get(settingsNotePath('FocusFlow'))?.content).toContain('language: ru');
  });
});
