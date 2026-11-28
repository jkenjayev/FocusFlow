import { useCallback } from 'react';
import { deviceLocales, resolveLanguage, translate, type Lang, type TFunction } from '../i18n';
import { useApp } from './context';

/** The language the app is showing (the setting, or the device language for "system"). */
export function useLang(): Lang {
  return useApp((s) => resolveLanguage(s.settings.language, deviceLocales()));
}

/** `t(key, vars)` for components; re-renders them when the language changes. */
export function useT(): TFunction {
  const lang = useLang();
  return useCallback<TFunction>((key, vars) => translate(lang, key, vars), [lang]);
}
