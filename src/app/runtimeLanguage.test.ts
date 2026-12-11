import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { FakeClock } from '../core/testUtils';
import { setActiveLanguage } from '../i18n';
import { createAppStore } from '../state/appStore';
import { AppController } from './controller';
import { fakePlatform, type FakeEnv } from './testPlatform';

// Text made by the app logic (warnings, notifications, sync messages) follows the Language setting.
const MIN = 60_000;
const PAGE_ID = '1429989fe8ac4effbc8f57f56486db54';
const PAGE_URL = `https://www.notion.so/My-Focus-${PAGE_ID}`;
const UUID = '1429989f-e8ac-4eff-bc8f-57f56486db54';

const CYRILLIC = /[Ѐ-ӿ]/;

let env: FakeEnv;
let clock: FakeClock;
let c: AppController;
let store: ReturnType<typeof createAppStore>;

beforeEach(async () => {
  env = fakePlatform();
  clock = new FakeClock();
  env.notion.share(UUID);
  store = createAppStore();
  c = await AppController.create(env.platform, store, clock);
  await c.createProfile('Me');
});

afterEach(async () => {
  await c.idle();
  c.dispose();
  setActiveLanguage('en');
});

async function finishFocus(): Promise<void> {
  c.start();
  clock.advance(25 * MIN);
  c.tick();
  await c.idle();
}

const warnings = () => store.getState().warnings.join(' | ');

describe('focus-music warning', () => {
  const BAD = { focusMusicEnabled: true, focusMusicUrl: 'https://example.com/x' } as const;

  it.each([
    ['en', 'Focus music: add a valid YouTube link in Settings'],
    ['ru', 'Музыка для фокуса: укажите корректную ссылку YouTube в настройках'],
    ['uz', 'Fokus musiqasi: sozlamalarda YouTube havolasini toʻgʻri kiriting'],
  ] as const)('is written in %s', async (language, expected) => {
    await c.updateSettings({ language, ...BAD });
    c.start();
    await c.idle();
    expect(store.getState().warnings).toContain(expected);
  });

  it('follows a language switch and comes back to English', async () => {
    await c.updateSettings({ language: 'ru', ...BAD });
    c.start();
    await c.idle();
    expect(warnings()).toContain('Музыка для фокуса');

    c.dismissWarnings();
    await c.updateSettings({ language: 'en' });
    c.pause();
    c.start();
    await c.idle();
    expect(store.getState().warnings).toContain('Focus music: add a valid YouTube link in Settings');
    expect(warnings()).not.toMatch(CYRILLIC);
  });

  it('keeps the system message after a translated label (Do Not Disturb)', async () => {
    env.failing.add('dnd');
    await c.updateSettings({ language: 'ru', dndDuringFocus: true });
    c.start();
    await c.idle();
    expect(store.getState().warnings).toContain("Не беспокоить: Couldn't find shortcut");
  });
});

describe('end-of-phase text', () => {
  it.each([
    ['en', 'Focus session complete', 'Break is over'],
    ['ru', 'Сессия фокуса завершена', 'Перерыв закончился'],
    ['uz', 'Fokus seansi yakunlandi', 'Tanaffus tugadi'],
  ] as const)('notifications are in %s', async (language, focusDone, breakDone) => {
    await c.updateSettings({ language });
    await finishFocus();
    expect(env.scheduled[0]?.title).toBe(focusDone); // the alert the phone OS posts at the end
    expect(env.notifications).toEqual([focusDone]);
    clock.advance(5 * MIN);
    c.tick();
    await c.idle();
    expect(env.notifications.at(-1)).toBe(breakDone);
    expect(env.scheduled.some((s) => s.title === breakDone)).toBe(true);
  });

  it.each([
    ['ru', 'Фокус завершён. Время для короткого перерыва.', 'Перерыв закончился. Пора сосредоточиться.'],
    ['uz', 'Fokus yakunlandi. Qisqa tanaffus vaqti.', 'Tanaffus tugadi. Diqqatni jamlash vaqti.'],
  ] as const)('spoken announcements are in %s', async (language, focusSpeech, breakSpeech) => {
    await c.updateSettings({ language, voiceAnnouncements: true });
    await finishFocus();
    expect(env.chimes[1]).toBe(`say:${focusSpeech}@70`);
    clock.advance(5 * MIN);
    c.tick();
    await c.idle();
    expect(env.chimes[3]).toBe(`say:${breakSpeech}@70`);
  });

  it('the Settings "test" button speaks the app language', async () => {
    await c.updateSettings({ language: 'ru', voiceAnnouncements: true });
    await c.testSignal('breakEnd');
    expect(env.chimes.at(-1)).toBe('say:Перерыв закончился. Пора сосредоточиться.@70');
  });

  it('the phone countdown notice is translated (phase, paused, time left)', async () => {
    await c.updateSettings({ language: 'ru' });
    c.setGoals({ blockGoal: 'Tenses' });
    c.start();
    await c.idle();
    expect(env.notices.at(-1)).toMatchObject({ title: 'Фокус · Tenses', text: 'Осталось', paused: false });
    clock.advance(3 * MIN);
    c.pause();
    await c.idle();
    expect(env.notices.at(-1)).toMatchObject({ title: 'Фокус · на паузе · Tenses', text: 'Осталось 22:00', endsAt: null, paused: true });
    // The Live Update's buttons are translated too.
    expect(env.notices.at(-1)?.live).toMatchObject({ toggleLabel: expect.stringMatching(/[Ѐ-ӿ]/), skipLabel: expect.stringMatching(/[Ѐ-ӿ]/) });

    await c.updateSettings({ language: 'uz' });
    c.start();
    await c.idle();
    expect(env.notices.at(-1)).toMatchObject({ title: 'Fokus · Tenses', text: 'Qolgan vaqt' });
  });

  it('English is restored after switching back', async () => {
    await c.updateSettings({ language: 'uz' });
    await c.updateSettings({ language: 'en' });
    await finishFocus();
    expect(env.notifications).toEqual(['Focus session complete']);
    expect(env.scheduled[0]?.title).toBe('Focus session complete');
  });

  it('the firm-break refusal follows the language and English comes back', async () => {
    await c.updateSettings({ language: 'ru', breakMode: 'firm' });
    await finishFocus();
    c.skip();
    expect(store.getState().warnings).toContain(
      'Включён строгий перерыв: сначала завершите этот перерыв. Режим можно изменить в настройках.',
    );
    c.dismissWarnings();
    await c.updateSettings({ language: 'uz' });
    c.skip();
    expect(warnings()).toContain('Qatʼiy tanaffus rejimi yoqilgan');
    c.dismissWarnings();
    await c.updateSettings({ language: 'en' });
    c.skip();
    expect(store.getState().warnings).toEqual(['Firm break mode is on: finish this break first. You can change the mode in Settings.']);
  });
});

describe('sync and permission messages', () => {
  const connect = async () => {
    env.notion.token = 'ntn_good';
    await c.connectNotion({ pageUrl: PAGE_URL, token: 'ntn_good' });
    await c.syncNow();
  };

  it.each([
    ['en', 'No internet connection. Changes are saved and will sync later.'],
    ['ru', 'Нет подключения к интернету. Изменения сохранены и будут синхронизированы позже.'],
    ['uz', 'Internet aloqasi yoʻq. Oʻzgarishlar saqlandi va keyinroq sinxronlanadi.'],
  ] as const)('an offline sync failure is in %s', async (language, expected) => {
    await c.updateSettings({ language });
    await connect();
    env.notion.offline = true;
    await c.syncNow();
    expect(store.getState().sync).toMatchObject({ status: 'error', message: expected });
  });

  it('switching the language back restores the English failure text', async () => {
    await c.updateSettings({ language: 'ru' });
    await connect();
    env.notion.offline = true;
    await c.syncNow();
    expect(store.getState().sync.message).toMatch(CYRILLIC);
    await c.updateSettings({ language: 'en' });
    await c.syncNow();
    expect(store.getState().sync.message).toBe('No internet connection. Changes are saved and will sync later.');
  });

  it('"not shared" and bad-link results returned to the UI are translated', async () => {
    await c.updateSettings({ language: 'ru' });
    env.notion.token = 'ntn_good';
    const res = await c.connectNotion({ pageUrl: `https://www.notion.so/Other-${'a'.repeat(32)}`, token: 'ntn_good' });
    expect(res).toEqual({ ok: false, message: 'Notion не видит эту страницу. В Notion: ••• → Подключения → добавьте интеграцию FocusFlow.' });
    const bad = await c.connectNotion({ pageUrl: 'hello', token: 'ntn_good' });
    expect(bad).toMatchObject({ ok: false, message: expect.stringContaining('Это не похоже на ссылку') });

    await c.updateSettings({ language: 'uz' });
    expect(await c.createProfile('   ')).toEqual({ ok: false, message: 'Profilga nom bering.' });
    await c.updateSettings({ language: 'en' });
    expect(await c.createProfile('   ')).toEqual({ ok: false, message: 'Give your profile a name.' });
  });

  it('Obsidian vault problems are translated, including the friendly permission text', async () => {
    await c.updateSettings({ language: 'ru' });
    await c.chooseVault();
    await finishFocus();
    env.vault.exists = false;
    await c.syncObsidian();
    expect(store.getState().obsidian.message).toBe('Папка хранилища не найдена. Проверьте, доступны ли диск или папка синхронизации.');

    env.vault.exists = true;
    env.vault.failWrites = 1;
    await c.syncObsidian();
    expect(store.getState().obsidian.message).toContain('У FocusFlow нет разрешения на запись в папку хранилища');

    await c.updateSettings({ language: 'en' });
    env.vault.exists = false;
    await c.syncObsidian();
    expect(store.getState().obsidian.message).toBe('The vault folder was not found. Is the drive or sync folder available?');
  });

  it('calendar access messages are translated', async () => {
    env.cal.grant = false;
    await c.updateSettings({ language: 'ru' });
    await c.enableCalendar();
    expect(store.getState().calendar.message).toContain('Системные настройки → Конфиденциальность и безопасность → Календари');
    await c.updateSettings({ language: 'uz' });
    await c.enableCalendar();
    expect(store.getState().calendar.message).toContain('taqvimga kirish');
    await c.updateSettings({ language: 'en' });
    await c.enableCalendar();
    expect(store.getState().calendar.message).toContain('Calendar access is off for FocusFlow');
  });
});

describe('data shared across devices stays English', () => {
  it.each(['ru', 'uz'] as const)('Notion rows and Obsidian notes written in %s are English', async (language) => {
    await c.updateSettings({ language });
    env.notion.token = 'ntn_good';
    await c.connectNotion({ pageUrl: PAGE_URL, token: 'ntn_good' });
    await c.chooseVault();
    c.setGoals({ blockGoal: 'Tenses' });
    await finishFocus();
    clock.advance(5 * MIN); // the break ends too
    c.tick();
    await c.idle();
    await c.syncNow();

    const rows = env.notion.rows(store.getState().profile!.sessionsDbId);
    expect(rows.length).toBeGreaterThan(0);
    const notion = JSON.stringify(rows.map((r) => r.properties));
    expect(notion).toContain('Focus · Tenses');
    expect(notion).not.toMatch(/Fokus|Qisqa/);
    expect(notion).not.toMatch(CYRILLIC);

    const notes = [...env.vault.files.entries()].filter(([rel]) => rel.includes('/Sessions/'));
    expect(notes.length).toBeGreaterThan(0);
    for (const [, file] of notes) {
      expect(file.content).toContain('focusflow: session');
      expect(file.content).toMatch(/^type: (focus|short-break|long-break)/m);
      expect(file.content).not.toMatch(CYRILLIC);
      expect(file.content).not.toMatch(/Fokus|Qisqa/);
    }
  });
});
