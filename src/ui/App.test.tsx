import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { AppController } from '../app/controller';
import { FakeClock } from '../core/testUtils';
import { PHONE_FEATURES, fakePlatform } from '../app/testPlatform';
import { createAppStore } from '../state/appStore';
import { App } from './App';
import { AppContext } from './context';

let controller: AppController;

async function mount(clock?: FakeClock, features?: typeof PHONE_FEATURES) {
  const env = fakePlatform(features);
  const store = createAppStore();
  controller = await AppController.create(env.platform, store, clock);
  render(
    <AppContext.Provider value={{ controller, store }}>
      <App />
    </AppContext.Provider>,
  );
  return { env, store };
}

beforeEach(() => {
  cleanup();
});

afterEach(async () => {
  cleanup();
  await controller?.idle();
  controller?.dispose();
});

async function createProfile(name = 'Ada') {
  fireEvent.change(screen.getByLabelText(/Profile name/), { target: { value: name } });
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
  });
}

describe('App', () => {
  it('first run asks only for a profile name (no email or password)', async () => {
    await mount();
    expect(screen.getByText('Welcome to FocusFlow')).toBeTruthy();
    expect(screen.queryByLabelText(/email|password/i)).toBeNull();
    expect((screen.getByRole('button', { name: 'Continue' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('walks from welcome through the optional Notion step to the timer', async () => {
    await mount();
    await createProfile('Ada');
    expect(await screen.findByText('Connect Notion')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Skip for now/ }));
    expect(await screen.findByText(/Good (morning|afternoon|evening|night|evening), Ada|Late night, Ada/)).toBeTruthy();
    expect(screen.getByText('25:00')).toBeTruthy();
  });

  it('starts and pauses the timer from the button', async () => {
    await mount();
    await createProfile();
    fireEvent.click(await screen.findByRole('button', { name: /Skip for now/ }));
    fireEvent.click(await screen.findByRole('button', { name: /Start/ }));
    expect(await screen.findByRole('button', { name: /Pause/ })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Pause/ }));
    expect(await screen.findByRole('button', { name: /Resume/ })).toBeTruthy();
  });

  it('changing the focus length in Settings updates the idle timer and the cycle summary', async () => {
    await mount();
    await createProfile();
    fireEvent.click(await screen.findByRole('button', { name: /Skip for now/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Settings' }));
    expect(screen.getByText(/4× focus · 3× short · 1× long = 2h 10m/)).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getByLabelText('Increase Focus minutes'));
    });
    await waitFor(() => expect(screen.getByText(/= 2h 30m/)).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Focus' }));
    expect(await screen.findByText('30:00')).toBeTruthy();
  });

  it('shows friendly empty states for dashboard and history', async () => {
    await mount();
    await createProfile();
    fireEvent.click(await screen.findByRole('button', { name: /Skip for now/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Dashboard' }));
    expect(await screen.findByText('No sessions yet')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'History' }));
    expect(await screen.findByText('Nothing here yet')).toBeTruthy();
  });

  it('shows a clear error for a bad Notion link without connecting', async () => {
    await mount();
    await createProfile();
    fireEvent.change(await screen.findByLabelText(/Notion page link/), { target: { value: 'nope' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Connect & sync/ }));
    });
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toContain('Notion page link');
  });

  it('lists blocked apps added in Settings and lets the user remove them', async () => {
    await mount();
    await createProfile();
    fireEvent.click(await screen.findByRole('button', { name: /Skip for now/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Settings' }));
    fireEvent.change(screen.getByLabelText('App name'), { target: { value: 'Telegram' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    });
    expect(await screen.findByLabelText('Remove Telegram')).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getByLabelText('Remove Telegram'));
    });
    await waitFor(() => expect(screen.queryByLabelText('Remove Telegram')).toBeNull());
  });

  async function toBreak(clock: FakeClock) {
    await createProfile();
    fireEvent.click(await screen.findByRole('button', { name: /Skip for now/ }));
    await act(async () => {
      controller.start();
      clock.advance(25 * 60_000);
      controller.tick();
      await controller.idle();
    });
  }

  it('flexible mode shows Skip and Pause during a break', async () => {
    const clock = new FakeClock(new Date().setHours(12, 0, 0, 0));
    await mount(clock);
    await toBreak(clock);
    expect(await screen.findByRole('button', { name: 'Skip' })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Pause/ })).toBeTruthy();
  });

  it('firm mode hides Skip, Pause and Reset during a break and says why', async () => {
    const clock = new FakeClock(new Date().setHours(12, 0, 0, 0));
    await mount(clock);
    await act(async () => {
      await controller.updateSettings({ breakMode: 'firm' });
    });
    await toBreak(clock);
    expect(await screen.findByText(/Firm break: step away/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Skip' })).toBeNull();
    expect(screen.queryByRole('button', { name: /Pause/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Reset' })).toBeNull();
  });

  it('a skipped break shows a health banner on Focus and highlighted on Dashboard and History', async () => {
    const clock = new FakeClock(new Date().setHours(12, 0, 0, 0));
    await mount(clock);
    await toBreak(clock);
    await act(async () => {
      controller.skip();
      await controller.idle();
    });
    expect(await screen.findByText(/Today: 1 break skipped/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Dashboard' }));
    expect(await screen.findByText('Skipped breaks')).toBeTruthy();
    expect(screen.getByText(/Break health/).textContent).toMatch(/1 of 1 breaks skipped \(100%\)/);
    fireEvent.click(screen.getByRole('button', { name: 'History' }));
    expect(await screen.findByText('⚠ Break skipped')).toBeTruthy();
  });

  it('Settings: break mode, separate signals and themes', async () => {
    await mount();
    await createProfile();
    fireEvent.click(await screen.findByRole('button', { name: /Skip for now/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Settings' }));

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Firm' }));
    });
    await waitFor(() => expect(screen.getByText('Firm: cannot skip')).toBeTruthy());

    await act(async () => {
      fireEvent.change(screen.getByLabelText('Break end sound'), { target: { value: 'Glass' } });
      fireEvent.change(screen.getByLabelText('Focus end sound'), { target: { value: 'Glass' } });
    });
    expect(await screen.findByText(/Both signals use the same sound/)).toBeTruthy();

    await act(async () => {
      fireEvent.change(screen.getByLabelText('Signal volume'), { target: { value: '0' } });
    });
    expect(await screen.findByText('Silent')).toBeTruthy();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Ocean/ }));
    });
    await waitFor(() => expect(document.documentElement.dataset.theme).toBe('ocean'));
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Dark' }));
    });
    await waitFor(() => expect(document.documentElement.dataset.appearance).toBe('dark'));
  });

  async function ready(clock?: FakeClock) {
    const m = await mount(clock);
    await createProfile();
    fireEvent.click(await screen.findByRole('button', { name: /Skip for now/ }));
    return m;
  }

  async function finishBlockAndBreak(clock: FakeClock) {
    await act(async () => {
      controller.start();
      clock.advance(25 * 60_000);
      controller.tick();
      await controller.idle();
      clock.advance(5 * 60_000);
      controller.tick();
      await controller.idle();
    });
  }

  it('goals: typing a cycle goal and a block goal on the Focus screen saves them', async () => {
    await ready();
    const cycle = await screen.findByLabelText(/Cycle goal/);
    const block = screen.getByLabelText(/Block goal/);
    await act(async () => {
      fireEvent.change(cycle, { target: { value: 'Focus on grammar' } });
      fireEvent.blur(cycle);
      fireEvent.change(block, { target: { value: 'Dynamic programming exercises' } });
      fireEvent.blur(block);
    });
    await waitFor(() => expect(controller.store.getState().snapshot).toMatchObject({ cycleGoal: 'Focus on grammar', blockGoal: 'Dynamic programming exercises' }));
  });

  it('goals: the block field becomes "Next block goal" during a break and keeps the previous title', async () => {
    const clock = new FakeClock(new Date().setHours(12, 0, 0, 0));
    await ready(clock);
    await act(async () => controller.setGoals({ blockGoal: 'Tenses' }));
    await act(async () => {
      controller.start();
      clock.advance(25 * 60_000);
      controller.tick();
      await controller.idle();
    });
    const field = (await screen.findByLabelText(/Next block goal/)) as HTMLInputElement;
    expect(field.value).toBe('Tenses');
  });

  it('quotes: a quote card appears after a break and the heart adds it to Liked quotes', async () => {
    const clock = new FakeClock(new Date().setHours(12, 0, 0, 0));
    await ready(clock);
    await act(async () => {
      await controller.updateSettings({ quotesAfterBreak: 'card' });
    });
    await finishBlockAndBreak(clock);
    const card = await screen.findByLabelText('Quote');
    expect(card.textContent).toMatch(/“.+”/);
    fireEvent.click(screen.getByRole('button', { name: 'Like this quote' }));
    expect(await screen.findByRole('button', { name: 'Remove from liked quotes' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Quotes' }));
    expect(await screen.findByRole('button', { name: 'Liked (1)' })).toBeTruthy();
    expect(screen.getAllByRole('button', { name: /^Unlike:/ })).toHaveLength(1);
  });

  it('quotes: another quote and dismiss on the card', async () => {
    await ready();
    await act(async () => controller.newQuote());
    const first = (await screen.findByLabelText('Quote')).textContent;
    await act(async () => controller.newQuote());
    expect((await screen.findByLabelText('Quote')).textContent).not.toBe(first);
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss quote' }));
    await waitFor(() => expect(screen.queryByLabelText('Quote')).toBeNull());
  });

  it('Quotes tab: empty liked list, browse all, search and like from the list', async () => {
    await ready();
    fireEvent.click(await screen.findByRole('button', { name: 'Quotes' }));
    expect(await screen.findByText('No liked quotes yet')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /^All \(/ }));
    const search = screen.getByLabelText('Search quotes');
    fireEvent.change(search, { target: { value: 'seneca' } });
    const likeButtons = await screen.findAllByRole('button', { name: /^Like:/ });
    expect(likeButtons.length).toBeGreaterThan(2);
    await act(async () => {
      fireEvent.click(likeButtons[0] as HTMLElement);
    });
    fireEvent.change(search, { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Liked (1)' }));
    expect(await screen.findAllByRole('button', { name: /^Unlike:/ })).toHaveLength(1);
    fireEvent.change(search, { target: { value: 'zzzz-no-match' } });
    expect(await screen.findByText('No quotes match')).toBeTruthy();
  });

  it('History: grouped by cycle goal with a filter, goal titles on the rows', async () => {
    const clock = new FakeClock(new Date().setHours(12, 0, 0, 0));
    await ready(clock);
    await act(async () => {
      controller.setGoals({ cycleGoal: 'Grammar', blockGoal: 'Tenses' });
      controller.start();
      clock.advance(25 * 60_000);
      controller.tick();
      await controller.idle();
      controller.skip(); // skip the break, back to focus
      controller.setGoals({ cycleGoal: 'Algorithms', blockGoal: 'DP' });
      controller.start();
      clock.advance(25 * 60_000);
      controller.tick();
      await controller.idle();
    });
    fireEvent.click(screen.getByRole('button', { name: 'History' }));
    expect((await screen.findAllByText(/· Tenses/)).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: 'By goal' }));
    const groups = await screen.findAllByTestId('history-group');
    expect(groups.map((g) => g.querySelector('.day-head')?.textContent)).toEqual(expect.arrayContaining([expect.stringContaining('Grammar'), expect.stringContaining('Algorithms')]));
    fireEvent.change(screen.getByLabelText('Cycle goal'), { target: { value: 'Grammar' } });
    await waitFor(() => expect(screen.getAllByTestId('history-group')).toHaveLength(1));
    expect(screen.queryByText(/· DP/)).toBeNull();
  });

  it('Dashboard: time per goal for cycle goals and block goals', async () => {
    const clock = new FakeClock(new Date().setHours(12, 0, 0, 0));
    await ready(clock);
    await act(async () => {
      controller.setGoals({ cycleGoal: 'Grammar', blockGoal: 'Tenses' });
      controller.start();
      clock.advance(25 * 60_000);
      controller.tick();
      await controller.idle();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Dashboard' }));
    const section = await screen.findByLabelText('Time per goal');
    expect(section.textContent).toContain('Grammar');
    expect(section.textContent).toContain('25m');
    fireEvent.click(screen.getByRole('button', { name: 'Block goals' }));
    await waitFor(() => expect(screen.getByLabelText('Time per goal').textContent).toContain('Tenses'));
  });

  it('Settings: Obsidian vault can be chosen, switched off and shows its status', async () => {
    await ready();
    fireEvent.click(await screen.findByRole('button', { name: 'Settings' }));
    expect(screen.getByText('Choose folder…')).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Choose folder…' }));
    });
    expect(await screen.findByText('/Users/me/Vault')).toBeTruthy();
    expect(screen.getByText('Syncing with vault')).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getByRole('switch', { name: 'Sync with Obsidian' }));
    });
    await waitFor(() => expect(screen.queryByText('Syncing with vault')).toBeNull());
  });

  it('Settings: quote mode and menu-bar click mode', async () => {
    await ready();
    fireEvent.click(await screen.findByRole('button', { name: 'Settings' }));
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Card' }));
      fireEvent.click(screen.getByRole('button', { name: '1 finger toggles' }));
    });
    await waitFor(() => expect(controller.store.getState().settings).toMatchObject({ quotesAfterBreak: 'card', menuBarClick: 'quick' }));
    expect(screen.getByText(/Two fingers/)).toBeTruthy();
  });

  it('Settings: the Dock icon is off by default and can be turned on', async () => {
    await ready();
    fireEvent.click(await screen.findByRole('button', { name: 'Settings' }));
    const sw = screen.getByRole('switch', { name: 'Show in the Dock' });
    expect(sw.getAttribute('aria-checked')).toBe('false');
    await act(async () => {
      fireEvent.click(sw);
    });
    await waitFor(() => expect(controller.store.getState().settings.showInDock).toBe(true));
  });

  it('phone layout: bottom tab bar class, no desktop-only settings', async () => {
    await mount(undefined, PHONE_FEATURES);
    await createProfile();
    fireEvent.click(await screen.findByRole('button', { name: /Skip for now/ }));
    expect(document.querySelector('.shell.mobile')).not.toBeNull();
    expect(document.querySelector('.drag')).toBeNull();
    expect(document.documentElement.dataset.platform).toBe('mobile');
    fireEvent.click(await screen.findByRole('button', { name: 'Settings' }));
    expect(screen.getByText('Break mode')).toBeTruthy();
    expect(screen.getByText('Quote after a break')).toBeTruthy();
    for (const hidden of ['Notch island', 'Show in the Dock', 'Menu-bar click', 'Full-screen break overlay', 'Obsidian', 'Focus protection']) {
      expect(screen.queryByText(hidden), hidden).toBeNull();
    }
    expect(screen.queryByRole('button', { name: 'Full screen' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Card' })).toBeTruthy();
  });

  it('desktop layout keeps everything', async () => {
    await mount();
    await createProfile();
    fireEvent.click(await screen.findByRole('button', { name: /Skip for now/ }));
    expect(document.querySelector('.shell.mobile')).toBeNull();
    fireEvent.click(await screen.findByRole('button', { name: 'Settings' }));
    for (const shown of ['Notch island', 'Show in the Dock', 'Menu-bar click', 'Full-screen break overlay', 'Focus protection']) {
      expect(screen.getAllByText(shown).length, shown).toBeGreaterThan(0);
    }
  });

  it('Settings: focus music link is validated, saved on blur and can be tried', async () => {
    const { env } = await mount();
    await createProfile();
    fireEvent.click(await screen.findByRole('button', { name: /Skip for now/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Settings' }));
    expect(screen.queryByLabelText('YouTube link')).toBeNull();
    await act(async () => {
      fireEvent.click(screen.getByLabelText('Focus music'));
    });
    const input = (await screen.findByLabelText('YouTube link')) as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'https://evil.example/x' } });
    expect(screen.getByRole('alert').textContent).toContain('not a YouTube');
    expect((screen.getByRole('button', { name: 'Try it now' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(input, { target: { value: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' } });
    await act(async () => {
      fireEvent.blur(input);
    });
    await waitFor(() => expect(controller.store.getState().settings.focusMusicUrl).toContain('dQw4w9WgXcQ'));
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Try it now' }));
    });
    expect(env.calls.some((x) => x.startsWith('player:start(dQw4w9WgXcQ'))).toBe(true);
    await act(async () => {
      env.playerHandlers.forEach((h) => h({ state: 'playing' }));
    });
    expect(await screen.findByText('Playing')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Stop' })).toBeTruthy();
  });

  it('Settings: Background Sounds shows the setup steps and checks the two shortcuts', async () => {
    await mount();
    await createProfile();
    fireEvent.click(await screen.findByRole('button', { name: /Skip for now/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Settings' }));
    await act(async () => {
      fireEvent.click(screen.getByLabelText('Background Sounds'));
    });
    expect(await screen.findByText(/Set Background Sounds/)).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getAllByRole('button', { name: 'Check my shortcuts' }).at(-1) as HTMLElement);
    });
    expect(await screen.findByText('On: found')).toBeTruthy();
    expect(screen.getByText('Off: missing')).toBeTruthy();
  });

  it('phone layout has no focus-music or Background Sounds controls', async () => {
    await mount(undefined, PHONE_FEATURES);
    await createProfile();
    fireEvent.click(await screen.findByRole('button', { name: /Skip for now/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Settings' }));
    expect(screen.queryByLabelText('Focus music')).toBeNull();
    expect(screen.queryByLabelText('Background Sounds')).toBeNull();
  });

  async function openSettings() {
    await createProfile();
    fireEvent.click(await screen.findByRole('button', { name: /Skip for now/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Settings' }));
  }

  it('Settings: turning the calendar on asks for permission, then lists calendars and saves the choices', async () => {
    const { env } = await mount();
    await openSettings();
    expect(screen.queryByLabelText('Show next event')).toBeNull();
    await act(async () => {
      fireEvent.click(screen.getByLabelText('Calendar'));
    });
    expect(env.calls).toContain('calendar:request');
    expect(await screen.findByLabelText('Show next event')).toBeTruthy();
    // Writable calendars only, with their account.
    const select = (await screen.findByLabelText('Calendar for focus blocks')) as HTMLSelectElement;
    const options = Array.from(select.options).map((o) => o.textContent);
    expect(options).toContain('Work · Google');
    expect(options).toContain('Home · iCloud');
    expect(options.join('|')).not.toContain('Holidays');
    await act(async () => {
      fireEvent.change(select, { target: { value: 'cal-google' } });
    });
    await waitFor(() => expect(controller.store.getState().settings.calendarLogId).toBe('cal-google'));
    await act(async () => {
      fireEvent.change(screen.getByLabelText('Warn before an event'), { target: { value: '15' } });
    });
    await waitFor(() => expect(controller.store.getState().settings.calendarWarnMinutes).toBe(15));
  });

  it('Settings: a refused permission shows how to fix it and leaves the switch off', async () => {
    const { env } = await mount();
    env.cal.grant = false;
    await openSettings();
    await act(async () => {
      fireEvent.click(screen.getByLabelText('Calendar'));
    });
    expect((await screen.findByRole('alert')).textContent).toContain('System Settings');
    expect(screen.getByLabelText('Calendar').getAttribute('aria-checked')).toBe('false');
    expect(screen.queryByLabelText('Show next event')).toBeNull();
  });

  it('Settings: calendars to read can be toggled, but never all off', async () => {
    await mount();
    await openSettings();
    await act(async () => {
      fireEvent.click(screen.getByLabelText('Calendar'));
    });
    const group = await screen.findByRole('group', { name: 'Calendars to read' });
    const chip = (name: string) => Array.from(group.querySelectorAll('button')).find((b) => b.textContent?.startsWith(name)) as HTMLElement;
    expect(chip('Work').getAttribute('aria-pressed')).toBe('true');
    await act(async () => {
      fireEvent.click(chip('Home'));
    });
    await waitFor(() => expect(controller.store.getState().settings.calendarReadIds).not.toContain('cal-icloud'));
    expect(controller.store.getState().settings.calendarReadIds.length).toBeGreaterThan(0);
    // Turn everything but one off, then try to turn off the last one: it stays on.
    for (const name of ['Holidays']) {
      await act(async () => {
        fireEvent.click(chip(name));
      });
    }
    const left = controller.store.getState().settings.calendarReadIds;
    expect(left).toEqual(['cal-google']);
    await act(async () => {
      fireEvent.click(chip('Work'));
    });
    expect(controller.store.getState().settings.calendarReadIds).toEqual(['cal-google']);
  });

  it('phone layout has no calendar controls', async () => {
    await mount(undefined, PHONE_FEATURES);
    await openSettings();
    expect(screen.queryByLabelText('Calendar')).toBeNull();
  });

  it('every page keeps its own scroll position (they share one scrolling area)', async () => {
    await mount();
    await openSettings();
    const main = document.querySelector('main.content') as HTMLElement;
    const goTo = async (name: string) => {
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name }));
      });
    };
    main.scrollTop = 640;
    fireEvent.scroll(main);
    await goTo('Dashboard');
    expect(main.scrollTop).toBe(0); // a page not visited yet starts at the top
    main.scrollTop = 90;
    fireEvent.scroll(main);
    await goTo('Settings');
    expect(main.scrollTop).toBe(640);
    await goTo('Dashboard');
    expect(main.scrollTop).toBe(90);
    await goTo('History');
    expect(main.scrollTop).toBe(0);
  });
});
