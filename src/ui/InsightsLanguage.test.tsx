import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { AppController } from '../app/controller';
import { FakeClock } from '../core/testUtils';
import { fakePlatform } from '../app/testPlatform';
import { setActiveLanguage, type Lang } from '../i18n';
import { createAppStore } from '../state/appStore';
import { App } from './App';
import { AppContext } from './context';

let controller: AppController;

/** An app with one completed focus block (with goals) and one skipped break, all today. */
async function mountWithHistory() {
  const clock = new FakeClock(new Date().setHours(12, 0, 0, 0));
  const env = fakePlatform();
  const store = createAppStore();
  controller = await AppController.create(env.platform, store, clock);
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
  await act(async () => {
    controller.setGoals({ cycleGoal: 'Grammar', blockGoal: 'Tenses' });
    controller.start();
    clock.advance(25 * 60_000);
    controller.tick();
    await controller.idle();
    controller.skip(); // skip the break: it is recorded as a skipped break
    await controller.idle();
  });
  return clock;
}

async function setLanguage(lang: Lang) {
  await act(async () => {
    await controller.updateSettings({ language: lang });
  });
}

beforeEach(() => {
  cleanup();
});

afterEach(async () => {
  cleanup();
  await controller?.idle();
  controller?.dispose();
  setActiveLanguage('en');
});

// The navigation is translated by another area, so open the page in English first, then switch the
// language: the page itself must re-render in the new language.
async function openPage(page: 'Dashboard' | 'History') {
  fireEvent.click(await screen.findByRole('button', { name: page }));
}

interface DashboardCopy {
  lang: Lang;
  title: string;
  subtitle: string;
  ranges: string[];
  rangeGroup: string;
  focusTime: string;
  skippedBreaks: string;
  health: RegExp;
  goalsRegion: string;
  cycle: string;
  block: string;
  chart: string;
  hours: string;
  noEnglish: RegExp[];
}

const DASHBOARD: DashboardCopy[] = [
  {
    lang: 'en',
    title: 'Dashboard',
    subtitle: 'Your focus, breaks and habits, in one place.',
    ranges: ['Today', '7 days', '30 days', 'All time'],
    rangeGroup: 'Time range',
    focusTime: 'Focus time',
    skippedBreaks: 'Skipped breaks',
    health: /Break health · 7 days: 1 of 1 breaks skipped \(100%\)/,
    goalsRegion: 'Time per goal',
    cycle: 'Cycle goals',
    block: 'Block goals',
    chart: 'Focus minutes, last 14 days',
    hours: 'When you focus best',
    noEnglish: [],
  },
  {
    lang: 'ru',
    title: 'Панель',
    subtitle: 'Фокус, перерывы и привычки — всё в одном месте.',
    ranges: ['Сегодня', '7 дней', '30 дней', 'Всё время'],
    rangeGroup: 'Период',
    focusTime: 'Время фокуса',
    skippedBreaks: 'Пропущенные перерывы',
    health: /Здоровье и перерывы · 7 дней: Пропущено перерывов: 1 из 1 \(100%\)/,
    goalsRegion: 'Время по целям',
    cycle: 'Цели циклов',
    block: 'Цели блоков',
    chart: 'Минуты фокуса за последние 14 дней',
    hours: 'Лучшее время для фокуса',
    noEnglish: [/Focus time/, /Time per goal/, /Break health/, /last 14 days/],
  },
  {
    lang: 'uz',
    title: 'Panel',
    subtitle: 'Fokus, tanaffuslar va odatlaringiz bir joyda.',
    ranges: ['Bugun', '7 kun', '30 kun', 'Butun davr'],
    rangeGroup: 'Davr',
    focusTime: 'Fokus vaqti',
    skippedBreaks: 'Oʻtkazib yuborilgan tanaffuslar',
    health: /Tanaffus va salomatlik · 7 kun: 1 ta tanaffusdan 1 tasi oʻtkazib yuborildi \(100%\)/,
    goalsRegion: 'Maqsadlar boʻyicha vaqt',
    cycle: 'Sikl maqsadlari',
    block: 'Blok maqsadlari',
    chart: 'Oxirgi 14 kundagi fokus daqiqalari',
    hours: 'Fokus uchun eng yaxshi vaqt',
    noEnglish: [/Focus time/, /Time per goal/, /Break health/, /last 14 days/],
  },
];

describe('Dashboard language', () => {
  it.each(DASHBOARD)('shows the Dashboard in $lang', async (c) => {
    await mountWithHistory();
    await openPage('Dashboard');
    await setLanguage(c.lang);

    expect((await screen.findByRole('heading', { level: 1 })).textContent).toBe(c.title);
    expect(screen.getByText(c.subtitle)).toBeTruthy();
    const group = screen.getByRole('group', { name: c.rangeGroup });
    expect(within(group).getAllByRole('button').map((b) => b.textContent)).toEqual(c.ranges);
    expect(screen.getByText(c.focusTime, { selector: '.kpi .label' })).toBeTruthy();
    expect(screen.getByText(c.skippedBreaks, { selector: '.kpi .label' })).toBeTruthy();
    expect(document.querySelector('section.health')?.textContent).toMatch(c.health);
    const goals = screen.getByLabelText(c.goalsRegion);
    expect(goals.textContent).toContain('Grammar'); // the user's own goal text is never translated
    expect(within(goals).getByRole('button', { name: c.cycle })).toBeTruthy();
    expect(within(goals).getByRole('button', { name: c.block })).toBeTruthy();
    expect(screen.getByText(c.chart)).toBeTruthy();
    expect(screen.getByText(c.hours)).toBeTruthy();

    const text = document.body.textContent ?? '';
    for (const english of c.noEnglish) expect(text).not.toMatch(english);
    expect(text).not.toMatch(/insights\./); // no missing-key placeholders
  });

  it('formats the durations with the language units', async () => {
    await mountWithHistory();
    await openPage('Dashboard');
    await setLanguage('ru');
    expect(screen.getByLabelText('Время по целям').textContent).toContain('25 мин');
    await setLanguage('uz');
    expect(screen.getByLabelText('Maqsadlar boʻyicha vaqt').textContent).toContain('25 daq');
    await setLanguage('en');
    expect(screen.getByLabelText('Time per goal').textContent).toContain('25m');
  });

  it('switching goal type and range works in Russian', async () => {
    await mountWithHistory();
    await openPage('Dashboard');
    await setLanguage('ru');
    fireEvent.click(screen.getByRole('button', { name: 'Цели блоков' }));
    await waitFor(() => expect(screen.getByLabelText('Время по целям').textContent).toContain('Tenses'));
    fireEvent.click(screen.getByRole('button', { name: 'Всё время' }));
    expect(document.querySelector('section.health')?.textContent).toContain('всё время');
  });

  it('the 14-day chart axis labels follow the language', async () => {
    await mountWithHistory();
    await openPage('Dashboard');
    const axis = () => [...document.querySelectorAll('svg.bars text')].map((n) => n.textContent ?? '');
    expect(axis().every((l) => /^[A-Z][a-z]{2} \d{1,2}$/.test(l))).toBe(true); // "Nov 15"
    await setLanguage('ru');
    expect(axis().every((l) => /^\d{1,2} [а-я]+\.?$/.test(l))).toBe(true); // "15 нояб."
    await setLanguage('uz');
    expect(axis().every((l) => /^\d{1,2}-[a-z]+$/.test(l))).toBe(true); // "15-noy"
  });
});

interface HistoryCopy {
  lang: Lang;
  title: string;
  byDay: string;
  byGoal: string;
  today: string;
  completed: string;
  skipped: string;
  subtitle: RegExp;
  del: string;
  confirm: string;
  cycleLabel: string;
  allGoals: string;
  minutes: RegExp;
}

const HISTORY: HistoryCopy[] = [
  {
    lang: 'en', title: 'History', byDay: 'By day', byGoal: 'By goal', today: 'Today', completed: 'Completed', skipped: '⚠ Break skipped',
    subtitle: /^2 sessions recorded\. Removing one here removes it on all synced devices\.$/, del: 'Delete session', confirm: 'Delete?',
    cycleLabel: 'Cycle goal', allGoals: 'All goals', minutes: /25 of 25 min/,
  },
  {
    lang: 'ru', title: 'История', byDay: 'По дням', byGoal: 'По целям', today: 'Сегодня', completed: 'Завершено', skipped: '⚠ Перерыв пропущен',
    subtitle: /^Записано сессий: 2\./, del: 'Удалить сессию', confirm: 'Удалить?',
    cycleLabel: 'Цель цикла', allGoals: 'Все цели', minutes: /25 из 25 мин/,
  },
  {
    lang: 'uz', title: 'Tarix', byDay: 'Kunlar boʻyicha', byGoal: 'Maqsadlar boʻyicha', today: 'Bugun', completed: 'Yakunlandi', skipped: '⚠ Tanaffus oʻtkazib yuborildi',
    subtitle: /^2 ta seans yozilgan\./, del: 'Seansni oʻchirish', confirm: 'Oʻchirilsinmi?',
    cycleLabel: 'Sikl maqsadi', allGoals: 'Barcha maqsadlar', minutes: /25 \/ 25 daq/,
  },
];

describe('History language', () => {
  it.each(HISTORY)('shows History in $lang, with a localized "Today" heading', async (c) => {
    await mountWithHistory();
    await openPage('History');
    await setLanguage(c.lang);

    expect((await screen.findByRole('heading', { level: 1 })).textContent).toBe(c.title);
    expect(document.querySelector('.page-head .sub')?.textContent).toMatch(c.subtitle);
    expect(screen.getByRole('button', { name: c.byDay })).toBeTruthy();
    expect(screen.getByRole('button', { name: c.byGoal })).toBeTruthy();
    expect(screen.getByLabelText(c.cycleLabel)).toBeTruthy();
    expect(screen.getByRole('option', { name: c.allGoals })).toBeTruthy();

    const head = screen.getByTestId('history-group').querySelector('.day-head');
    expect(head?.textContent).toBe(c.today);
    expect(screen.getByText(c.completed, { selector: '.chip' })).toBeTruthy();
    expect(screen.getByText(c.skipped, { selector: '.chip' })).toBeTruthy();
    expect(document.body.textContent).toMatch(c.minutes);
    expect(document.body.textContent).not.toMatch(/insights\./);

    // Delete asks for confirmation in the same language.
    const del = screen.getAllByLabelText(c.del)[0] as HTMLElement;
    fireEvent.click(del);
    expect(screen.getByRole('button', { name: c.confirm })).toBeTruthy();
  });

  it('a skipped break says so in the row, and the goal grouping localizes counts', async () => {
    await mountWithHistory();
    await openPage('History');
    await setLanguage('ru');
    expect(document.body.textContent).toContain('этот перерыв пропущен');
    fireEvent.click(screen.getByRole('button', { name: 'По целям' }));
    const head = (await screen.findAllByTestId('history-group'))[0]?.querySelector('.day-head')?.textContent ?? '';
    expect(head).toContain('Grammar');
    expect(head).toContain('25 мин');
    expect(head).toMatch(/1 блок/);
  });

  it('with no goal, the goal grouping names the group in the language', async () => {
    const clock = await mountWithHistory();
    await act(async () => {
      controller.setGoals({ cycleGoal: '', blockGoal: '' });
      controller.start();
      clock.advance(25 * 60_000);
      controller.tick();
      await controller.idle();
    });
    await openPage('History');
    await setLanguage('uz');
    fireEvent.click(screen.getByRole('button', { name: 'Maqsadlar boʻyicha' }));
    const heads = (await screen.findAllByTestId('history-group')).map((g) => g.querySelector('.day-head')?.textContent ?? '');
    expect(heads.some((h) => h.startsWith('Maqsadsiz'))).toBe(true);
  });

  it('the empty state is translated', async () => {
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
    await openPage('History');
    await setLanguage('ru');
    expect(await screen.findByText('Пока ничего нет')).toBeTruthy();
    await setLanguage('uz');
    expect(await screen.findByText('Hozircha hech narsa yoʻq')).toBeTruthy();
    await setLanguage('en');
    expect(await screen.findByText('Nothing here yet')).toBeTruthy();
  });
});
