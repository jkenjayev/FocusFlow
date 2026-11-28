import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { AppController } from '../app/controller';
import { fakePlatform } from '../app/testPlatform';
import { LANGUAGE_NAMES } from '../i18n';
import { createAppStore } from '../state/appStore';
import { App } from './App';
import { AppContext } from './context';

let controller: AppController;

async function openSettings() {
  const env = fakePlatform();
  const store = createAppStore();
  controller = await AppController.create(env.platform, store);
  render(
    <AppContext.Provider value={{ controller, store }}>
      <App />
    </AppContext.Provider>,
  );
  fireEvent.change(screen.getByLabelText(/Profile name/), { target: { value: 'Ada' } });
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
  });
  fireEvent.click(await screen.findByRole('button', { name: /Skip for now/ }));
  fireEvent.click(await screen.findByRole('button', { name: 'Settings' }));
}

/** The Language row's segmented control, found by its (translated) label. */
function languageGroup(label: string) {
  return screen.getByRole('group', { name: label });
}

async function choose(label: string, button: string) {
  await act(async () => {
    fireEvent.click(within(languageGroup(label)).getByRole('button', { name: button }));
  });
}

const pageTitle = () => screen.getByRole('heading', { level: 1 }).textContent;
const savedLanguage = () => controller.store.getState().settings.language;

beforeEach(() => {
  cleanup();
  // A fixed device language, so "System" never depends on the machine running the tests.
  vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['en-US']);
});

afterEach(async () => {
  cleanup();
  vi.restoreAllMocks();
  await controller?.idle();
  controller?.dispose();
});

describe('Settings: language', () => {
  it('offers System plus each language written in itself, and starts on System', async () => {
    await openSettings();
    const group = languageGroup('Language');
    const names = within(group).getAllByRole('button').map((b) => b.textContent);
    expect(names).toEqual(['System', LANGUAGE_NAMES.en, LANGUAGE_NAMES.ru, LANGUAGE_NAMES.uz]);
    expect(names).toEqual(['System', 'English', 'Русский', 'Oʻzbekcha']);
    expect(savedLanguage()).toBe('system');
    expect(within(group).getByRole('button', { name: 'System' }).getAttribute('aria-pressed')).toBe('true');
    expect(pageTitle()).toBe('Settings');
  });

  it('Русский saves the language and switches the page to Russian', async () => {
    await openSettings();
    await choose('Language', 'Русский');
    await waitFor(() => expect(savedLanguage()).toBe('ru'));
    await waitFor(() => expect(pageTitle()).toBe('Настройки'));
    expect(screen.getByText('Ритм')).toBeTruthy();
    expect(screen.getByRole('textbox', { name: 'Минуты фокуса' })).toBeTruthy();
    expect(screen.queryByText('Rhythm')).toBeNull();
    const group = languageGroup('Язык');
    expect(within(group).getByRole('button', { name: 'Русский' }).getAttribute('aria-pressed')).toBe('true');
    expect(within(group).getByRole('button', { name: 'English' }).getAttribute('aria-pressed')).toBe('false');
    // The native names do not change with the language.
    expect(within(group).getAllByRole('button').map((b) => b.textContent)).toEqual(['Системный', 'English', 'Русский', 'Oʻzbekcha']);
  });

  it('Oʻzbekcha switches the page to Uzbek (Latin script)', async () => {
    await openSettings();
    await choose('Language', 'Oʻzbekcha');
    await waitFor(() => expect(savedLanguage()).toBe('uz'));
    await waitFor(() => expect(pageTitle()).toBe('Sozlamalar'));
    expect(screen.getByText('Ritm')).toBeTruthy();
    expect(screen.getByRole('textbox', { name: 'Fokus daqiqalari' })).toBeTruthy();
    expect(within(languageGroup('Til')).getByRole('button', { name: 'Oʻzbekcha' }).getAttribute('aria-pressed')).toBe('true');
  });

  it('System follows the device language (Russian here)', async () => {
    await openSettings();
    await choose('Language', 'English');
    await waitFor(() => expect(savedLanguage()).toBe('en'));
    expect(pageTitle()).toBe('Settings');

    vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['ru-RU', 'en-US']);
    await choose('Language', 'System');
    await waitFor(() => expect(savedLanguage()).toBe('system'));
    await waitFor(() => expect(pageTitle()).toBe('Настройки'));
    expect(within(languageGroup('Язык')).getByRole('button', { name: 'Системный' }).getAttribute('aria-pressed')).toBe('true');
  });

  it('System falls back to English when the device language is not one of ours', async () => {
    vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['de-DE']);
    await openSettings();
    expect(savedLanguage()).toBe('system');
    expect(pageTitle()).toBe('Settings');
  });

  it('switching back to English restores the English text', async () => {
    await openSettings();
    await choose('Language', 'Oʻzbekcha');
    await waitFor(() => expect(pageTitle()).toBe('Sozlamalar'));
    await choose('Til', 'English');
    await waitFor(() => expect(savedLanguage()).toBe('en'));
    await waitFor(() => expect(pageTitle()).toBe('Settings'));
    expect(screen.getByText('Rhythm')).toBeTruthy();
    expect(screen.getByRole('textbox', { name: 'Focus minutes' })).toBeTruthy();
    expect(screen.queryByText('Ritm')).toBeNull();
    expect(within(languageGroup('Language')).getByRole('button', { name: 'English' }).getAttribute('aria-pressed')).toBe('true');
  });
});
