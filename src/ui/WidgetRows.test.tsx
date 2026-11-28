import { afterEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { AppController } from '../app/controller';
import { PHONE_FEATURES, fakePlatform } from '../app/testPlatform';
import { createAppStore } from '../state/appStore';
import { AppContext } from './context';
import { WidgetRows } from './WidgetRows';

let controller: AppController;

async function mount(features?: typeof PHONE_FEATURES) {
  const env = fakePlatform(features);
  const store = createAppStore();
  controller = await AppController.create(env.platform, store);
  render(
    <AppContext.Provider value={{ controller, store }}>
      <WidgetRows />
    </AppContext.Provider>,
  );
  return { env, store };
}

afterEach(async () => {
  cleanup();
  await controller?.idle();
  controller?.dispose();
});

describe('WidgetRows', () => {
  it('is only for phones', async () => {
    await mount();
    expect(screen.queryByRole('button', { name: 'Add timer widget' })).toBeNull();
  });

  it('asks the launcher for each widget and says what to do next', async () => {
    const { env } = await mount(PHONE_FEATURES);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Add timer widget' }));
    });
    expect(env.calls).toContain('widgets:pin(timer)');
    expect((await screen.findByRole('status')).textContent).toContain('Confirm');
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Add today widget' }));
    });
    expect(env.calls).toContain('widgets:pin(today)');
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Add dashboard widget' }));
    });
    expect(env.calls).toContain('widgets:pin(dashboard)');
  });

  it('explains the manual way when the launcher cannot be asked', async () => {
    const { env } = await mount(PHONE_FEATURES);
    env.failing.add('widgets');
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Add today widget' }));
    });
    expect((await screen.findByRole('status')).textContent).toContain('Long-press the home screen');
  });

  it('speaks Russian and Uzbek', async () => {
    await mount(PHONE_FEATURES);
    await act(async () => {
      await controller.updateSettings({ language: 'ru' });
    });
    expect(screen.getByRole('button', { name: 'Добавить виджет таймера' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Добавить виджет «Панель»' })).toBeTruthy();
    await act(async () => {
      await controller.updateSettings({ language: 'uz' });
    });
    expect(screen.getByRole('button', { name: 'Taymer vidjetini qoʻshish' })).toBeTruthy();
  });
});
