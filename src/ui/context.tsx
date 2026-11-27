import { createContext, useContext } from 'react';
import type { StoreApi } from 'zustand/vanilla';
import type { AppController } from '../app/controller';
import { useAppState, type AppState } from '../state/appStore';

export interface AppContextValue {
  controller: AppController;
  store: StoreApi<AppState>;
}

export const AppContext = createContext<AppContextValue | null>(null);

export function useController(): AppController {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('AppContext missing');
  return ctx.controller;
}

export function useApp<T>(selector: (s: AppState) => T): T {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('AppContext missing');
  return useAppState(ctx.store, selector);
}
