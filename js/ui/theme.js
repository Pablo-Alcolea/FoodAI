// Light / dark theme. profile.theme is 'light' (default), 'dark' or 'system' (follow the phone or computer).
// index.html runs a tiny copy of this before the app loads, so the page doesn't flash white at night.

export const THEMES = {
  light: 'Light',
  dark: 'Dark',
  system: 'Same as my device'
};

const BAR_COLOR = { light: '#FFFFFF', dark: '#101412' };
const darkQuery = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;

export function effectiveTheme(pref) {
  if (pref === 'dark') return 'dark';
  if (pref === 'system' && darkQuery && darkQuery.matches) return 'dark';
  return 'light';
}

export function applyTheme(pref) {
  const theme = effectiveTheme(pref);
  const root = document.documentElement;
  if (root.dataset.theme !== theme) root.dataset.theme = theme;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', BAR_COLOR[theme]);
}

/** Calls fn when the device switches between light and dark. */
export function onSystemThemeChange(fn) {
  if (darkQuery && darkQuery.addEventListener) darkQuery.addEventListener('change', fn);
}
