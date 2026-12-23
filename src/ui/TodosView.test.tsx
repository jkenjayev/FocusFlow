import { afterEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { AppController } from '../app/controller';
import { PHONE_FEATURES, fakePlatform, type FakeEnv } from '../app/testPlatform';
import { MAX_TODOS } from '../core/todos';
import { FakeClock } from '../core/testUtils';
import { createAppStore } from '../state/appStore';
import { App } from './App';
import { AppContext } from './context';

let controller: AppController;

async function mount(opts: { phone?: boolean; env?: FakeEnv; clock?: FakeClock } = {}) {
  const env = opts.env ?? fakePlatform(opts.phone ? PHONE_FEATURES : undefined);
  const store = createAppStore();
  controller = await AppController.create(env.platform, store, opts.clock);
  if (!store.getState().profile) await controller.createProfile('Ada');
  render(<AppContext.Provider value={{ controller, store }}><App /></AppContext.Provider>);
  return { env, store };
}

const tab = (name: string) => fireEvent.click(within(screen.getByRole('navigation')).getByRole('button', { name }));
const add = (text: string) => {
  fireEvent.change(screen.getByLabelText('New item'), { target: { value: text } });
  fireEvent.click(screen.getByRole('button', { name: 'Add' }));
};
const goalButton = (text: string, name: string) => within(screen.getByRole('group', { name: `Use as a goal: ${text}` })).getByRole('button', { name });

afterEach(async () => {
  cleanup();
  await controller.idle();
  controller.dispose();
});

describe('To-do tab', () => {
  it('adds items, and says when one is already there', async () => {
    await mount();
    tab('To-do');
    expect(screen.getByText('Nothing to do yet')).toBeTruthy();
    add('Read chapter 3');
    expect(screen.getByText('1 item to do')).toBeTruthy();
    expect((screen.getByLabelText('New item') as HTMLInputElement).value).toBe('');
    add('read chapter 3');
    expect(screen.getByRole('alert').textContent).toBe('This is already on your list.');
  });

  it('says when the list is full', async () => {
    const env = fakePlatform();
    const todos = Array.from({ length: MAX_TODOS }, (_, i) => ({ id: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`, text: `Item ${i}`, done: false, createdAt: i, updatedAt: i, deleted: false }));
    await env.kv.set('data.json', JSON.stringify({ version: 1, todos }));
    await mount({ env });
    tab('To-do');
    expect(screen.getByText('200 items to do')).toBeTruthy();
    add('One too many');
    expect(screen.getByRole('alert').textContent).toContain(`${MAX_TODOS} items`);
  });

  it('ticks, un-ticks, clears and deletes', async () => {
    await mount();
    tab('To-do');
    add('One');
    add('Two');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Mark as done: One' }));
    expect(screen.getByText('Done (1)')).toBeTruthy();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Mark as not done: One' }));
    expect(screen.queryByText('Done (1)')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Delete: Two' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Mark as done: One' }));
    expect(screen.getByText('All done')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Clear done' }));
    expect(screen.getByText('Nothing to do yet')).toBeTruthy();
  });

  it('edits the text: Enter saves, Esc cancels', async () => {
    await mount();
    tab('To-do');
    add('One');
    fireEvent.click(screen.getByRole('button', { name: 'Edit: One' }));
    fireEvent.change(screen.getByLabelText('Item text'), { target: { value: 'Nope' } });
    fireEvent.keyDown(screen.getByLabelText('Item text'), { key: 'Escape' });
    fireEvent.click(screen.getByRole('button', { name: 'Edit: One' }));
    fireEvent.change(screen.getByLabelText('Item text'), { target: { value: 'Uno' } });
    fireEvent.keyDown(screen.getByLabelText('Item text'), { key: 'Enter' });
    expect(screen.getByRole('button', { name: 'Edit: Uno' })).toBeTruthy();
  });

  it('makes one item the cycle goal and another the block goal, and saves them with the session', async () => {
    const clock = new FakeClock();
    const { store, env } = await mount({ clock });
    tab('To-do');
    add('Grammar');
    add('Tenses');
    fireEvent.click(goalButton('Grammar', 'Cycle'));
    fireEvent.click(goalButton('Tenses', 'Block'));
    expect(goalButton('Grammar', 'Cycle').getAttribute('aria-pressed')).toBe('true');
    expect(goalButton('Grammar', 'Block').getAttribute('aria-pressed')).toBe('false');
    expect(env.islandStates.at(-1)).toMatchObject({ cycleGoal: 'Grammar', blockGoal: 'Tenses' });
    tab('Focus');
    expect((screen.getByLabelText(/^Cycle goal/) as HTMLInputElement).value).toBe('Grammar');

    await act(async () => {
      controller.start();
      clock.advance(25 * 60_000);
      controller.tick();
      await controller.idle();
    });
    expect(store.getState().records.at(-1)).toMatchObject({ cycleGoal: 'Grammar', blockGoal: 'Tenses', completed: true });
    tab('To-do');
    expect(screen.getByRole('checkbox', { name: 'Mark as done: Tenses' })).toBeTruthy(); // finishing a block does not tick it
    expect(goalButton('Tenses', 'Next block')).toBeTruthy();
  });

  it('is still there after a restart', async () => {
    const { env } = await mount();
    act(() => void controller.todos.add('Keep me'));
    await controller.idle();
    controller.dispose();
    cleanup();
    await mount({ env });
    tab('To-do');
    expect(screen.getByText('Keep me')).toBeTruthy();
  });
});

describe.each([['desktop', false], ['phone', true]] as const)('"From to-do" on the %s Focus screen', (_name, phone) => {
  const picker = (kind: string) => screen.queryByRole('combobox', { name: `Choose the ${kind} goal from the to-do list` }) as HTMLSelectElement | null;

  it('is hidden without open items', async () => {
    await mount({ phone });
    expect(picker('block')).toBeNull();
    act(() => void controller.todos.add('One'));
    expect(picker('block')).not.toBeNull();
  });

  it('fills the cycle and the block goal', async () => {
    const { store } = await mount({ phone });
    act(() => { controller.todos.add('Grammar'); controller.todos.add('Tenses'); });
    const choose = (kind: string, text: string) => {
      const select = picker(kind)!;
      fireEvent.change(select, { target: { value: within(select).getByRole<HTMLOptionElement>('option', { name: text }).value } });
    };
    choose('cycle', 'Grammar');
    choose('block', 'Tenses');
    expect(store.getState().snapshot).toMatchObject({ cycleGoal: 'Grammar', blockGoal: 'Tenses' });
    expect(picker('block')!.selectedOptions[0]?.textContent).toBe('Tenses');
  });
});
