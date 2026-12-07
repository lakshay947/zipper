export type ThemePreference = 'system' | 'black' | 'white';
export type ResolvedTheme = 'black' | 'white';

const THEME_STORAGE_KEY = 'zipper-theme';

export function getThemePreference(): ThemePreference {
  try {
    const raw = localStorage.getItem(THEME_STORAGE_KEY);
    if (raw === 'black' || raw === 'white' || raw === 'system') {
      return raw;
    }
  } catch {
    // Ignore storage read errors in restricted contexts.
  }
  return 'system';
}

export function resolveTheme(pref: ThemePreference): ResolvedTheme {
  if (pref === 'black' || pref === 'white') return pref;
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'black' : 'white';
  }
  return 'black';
}

export function applyTheme(pref: ThemePreference): ResolvedTheme {
  const resolved = resolveTheme(pref);
  try {
    localStorage.setItem(THEME_STORAGE_KEY, pref);
  } catch {
    // Ignore storage write errors.
  }
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.theme = resolved;
    document.documentElement.style.colorScheme = resolved === 'black' ? 'dark' : 'light';
  }
  return resolved;
}
