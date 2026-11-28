import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { AppController } from '../app/controller';
import { fakePlatform } from '../app/testPlatform';
import { relativeTime } from '../core/cycle';
import { QUOTES, authorOf, quoteText } from '../core/quotes';
import { translate, type Lang } from '../i18n';
import { createAppStore } from '../state/appStore';
import { App } from './App';
import { AppContext } from './context';

let controller: AppController;

/** Mounts the app; `lang` is applied before the first render (as a saved setting would be). */
async function mount(lang?: Lang) {
  const env = fakePlatform();
  const store = createAppStore();
  controller = await AppController.create(env.platform, store);
  if (lang) await controller.updateSettings({ language: lang });
  render(
    <AppContext.Provider value={{ controller, store }}>
      <App />
    </AppContext.Provider>,
  );
}

async function setLanguage(lang: Lang) {
  await act(async () => {
    await controller.updateSettings({ language: lang });
  });
}

/** Creates a profile (first run) and skips the Notion step; `labels` are the visible texts in the language under test. */
async function enterApp(labels: { name: string; continue: string; skip: RegExp }) {
  fireEvent.change(screen.getByLabelText(new RegExp(labels.name)), { target: { value: 'Ada' } });
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: labels.continue }));
  });
  fireEvent.click(await screen.findByRole('button', { name: labels.skip }));
}

beforeEach(() => cleanup());
afterEach(async () => {
  cleanup();
  await controller?.idle();
  controller?.dispose();
});

const NAV = {
  en: { main: 'Main', focus: 'Focus', dashboard: 'Dashboard', history: 'History', quotes: 'Quotes', settings: 'Settings' },
  ru: { main: 'Главное меню', focus: 'Фокус', dashboard: 'Панель', history: 'История', quotes: 'Цитаты', settings: 'Настройки' },
  uz: { main: 'Asosiy menyu', focus: 'Fokus', dashboard: 'Panel', history: 'Tarix', quotes: 'Iqtiboslar', settings: 'Sozlamalar' },
} as const;

describe('App shell language', () => {
  it.each(['en', 'ru', 'uz'] as const)('sidebar navigation is in %s', async (lang) => {
    await mount(lang);
    await enterApp(
      lang === 'ru'
        ? { name: 'Имя профиля', continue: 'Продолжить', skip: /Пропустить, работать офлайн/ }
        : lang === 'uz'
          ? { name: 'Profil nomi', continue: 'Davom etish', skip: /Hozircha oʻtkazib yuborish/ }
          : { name: 'Profile name', continue: 'Continue', skip: /Skip for now/ },
    );
    const nav = screen.getByRole('navigation', { name: NAV[lang].main });
    for (const key of ['focus', 'dashboard', 'history', 'quotes', 'settings'] as const) {
      expect(within(nav).getByRole('button', { name: NAV[lang][key] }), `${lang}:${key}`).toBeTruthy();
    }
    if (lang !== 'en') {
      expect(within(nav).queryByRole('button', { name: 'Dashboard' })).toBeNull();
      expect(within(nav).queryByRole('button', { name: 'Settings' })).toBeNull();
    }
  });

  it('switching the language while the app is open re-labels the sidebar and the Focus screen', async () => {
    await mount();
    await enterApp({ name: 'Profile name', continue: 'Continue', skip: /Skip for now/ });
    expect(screen.getByRole('button', { name: 'Dashboard' })).toBeTruthy();
    expect(screen.getByText('Offline mode')).toBeTruthy();

    await setLanguage('ru');
    expect(screen.getByRole('button', { name: 'Панель' })).toBeTruthy();
    expect(screen.getByText(/Офлайн-режим/)).toBeTruthy();
    expect(screen.getByRole('status').textContent).toBe('Подключите Notion в настройках');
    expect(screen.getByLabelText(/Цель цикла/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Старт' })).toBeTruthy();
    expect(screen.getByText('Бесплатный профиль')).toBeTruthy();
    expect(screen.getByText(/Доброй ночи, Ada|Доброе утро, Ada|Добрый день, Ada|Добрый вечер, Ada/)).toBeTruthy();
    expect(screen.getByText('Сессия 1 из 4')).toBeTruthy();

    await setLanguage('uz');
    expect(screen.getByRole('button', { name: 'Sozlamalar' })).toBeTruthy();
    expect(screen.getByText(/Oflayn rejim/)).toBeTruthy();
    expect(screen.getByLabelText(/Sikl maqsadi/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Boshlash' })).toBeTruthy();
    expect(screen.getByText('4 tadan 1-seans')).toBeTruthy();

    await setLanguage('en');
    expect(screen.getByRole('button', { name: 'Dashboard' })).toBeTruthy();
    expect(screen.getByText('Session 1 of 4')).toBeTruthy();
  });

  it('Quotes tab: labels, search and empty states follow the language, and rows show the quote for that language', async () => {
    await mount();
    await enterApp({ name: 'Profile name', continue: 'Continue', skip: /Skip for now/ });
    await setLanguage('ru');
    fireEvent.click(screen.getByRole('button', { name: 'Цитаты' }));
    expect(await screen.findByRole('heading', { name: 'Цитаты' })).toBeTruthy();
    expect(screen.getByRole('group', { name: 'Список цитат' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Избранные (0)' })).toBeTruthy();
    expect(screen.getByText('Избранных цитат пока нет')).toBeTruthy();
    expect(screen.getByLabelText('Поиск цитат')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: new RegExp(`^Все \\(${QUOTES.length}\\)$`) }));
    const first = QUOTES[0]!;
    // Falls back to English until a translation exists, so compare with the helper rather than fixed text.
    const row = (await screen.findAllByText(`«${quoteText(first, 'ru')}»`))[0] as HTMLElement;
    expect(row).toBeTruthy();
    expect(row.parentElement?.textContent).toContain(`— ${authorOf(first, 'ru')}`);
    expect(screen.getAllByRole('button', { name: /^В избранное: / }).length).toBeGreaterThan(2);

    fireEvent.change(screen.getByLabelText('Поиск цитат'), { target: { value: 'zzzz-no-match' } });
    expect(await screen.findByText('Ничего не найдено')).toBeTruthy();
    expect(screen.getByText('Попробуйте изменить запрос.')).toBeTruthy();

    await setLanguage('uz');
    expect(screen.getByRole('heading', { name: 'Iqtiboslar' })).toBeTruthy();
    expect(screen.getByLabelText('Iqtiboslarni qidirish')).toBeTruthy();
    expect(screen.getByText('Mos iqtiboslar topilmadi')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Sevimli (0)' })).toBeTruthy();
  });

  it('quote card and goal hints are in Uzbek', async () => {
    await mount();
    await enterApp({ name: 'Profile name', continue: 'Continue', skip: /Skip for now/ });
    await setLanguage('uz');
    await act(async () => controller.newQuote());
    const card = await screen.findByLabelText('Iqtibos');
    expect(card.textContent).toContain('Sevimlilarga');
    expect(within(card).getByRole('button', { name: 'Bu iqtibosni sevimlilarga qoʻshish' })).toBeTruthy();
    expect(within(card).getByRole('button', { name: 'Iqtibosni yashirish' })).toBeTruthy();
    expect(screen.getByText('Shu fokus bloki bilan birga saqlanadi.')).toBeTruthy();
  });

  it('the Welcome screen is in Russian when the language is Russian', async () => {
    await mount('ru');
    expect(screen.getByText('Добро пожаловать в FocusFlow')).toBeTruthy();
    expect(screen.getByLabelText(/Имя профиля/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Продолжить' })).toBeTruthy();
    expect(screen.queryByText('Welcome to FocusFlow')).toBeNull();
    fireEvent.change(screen.getByLabelText(/Имя профиля/), { target: { value: 'Ada' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Продолжить' }));
    });
    expect(await screen.findByText('Подключение Notion')).toBeTruthy();
    expect(screen.getByText(/Здравствуйте, Ada!/)).toBeTruthy();
    expect(screen.getByLabelText(/Ссылка на страницу Notion/)).toBeTruthy();
    expect(screen.getByLabelText(/Токен интеграции/)).toBeTruthy();
    expect(screen.getByRole('button', { name: /Подключить и синхронизировать/ })).toBeTruthy();
    // Notion's own menu names stay as the Notion app shows them, and the bold parts remain bold.
    expect(document.querySelector('.steps li b')?.textContent).toBe('Settings → Connections → Develop or manage integrations');
  });

  it('the Welcome screen is in Uzbek when the language is Uzbek', async () => {
    await mount('uz');
    expect(screen.getByText('FocusFlow ilovasiga xush kelibsiz')).toBeTruthy();
    expect(screen.getByLabelText(/Profil nomi/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Davom etish' })).toBeTruthy();
  });
});

describe('relativeTime in a language', () => {
  const now = 1_000_000_000_000;
  const ru = (key: string, vars?: Record<string, string | number>) => translate('ru', key, vars);
  const uz = (key: string, vars?: Record<string, string | number>) => translate('uz', key, vars);

  it.each([
    [null, 'никогда', 'hech qachon'],
    [now - 10_000, 'только что', 'hozirgina'],
    [now - 5 * 60_000, '5 мин назад', '5 daqiqa oldin'],
    [now - 3 * 3_600_000, '3 ч назад', '3 soat oldin'],
    [now - 24 * 3_600_000, 'вчера', 'kecha'],
    [now - 4 * 86_400_000, '4 дня назад', '4 kun oldin'],
    [now - 5 * 86_400_000, '5 дней назад', '5 kun oldin'],
  ])('%s', (then, expectedRu, expectedUz) => {
    expect(relativeTime(then, now, ru)).toBe(expectedRu);
    expect(relativeTime(then, now, uz)).toBe(expectedUz);
  });
});
