import { read, write } from '../../data/db/local-storage.js';

const STORAGE_KEYS = {
  THEME: 'ec_theme',
} as const;

type Theme = 'light' | 'dark';

/**
 * Initializes and manages light/dark mode theme selection.
 * Reads preferences from local storage and falls back to system preferences.
 */
export function initTheme(): void {
  const toggleBtn = document.getElementById('theme-toggle') as HTMLButtonElement | null;
  
  // 1. Determine active theme (localStorage -> system setting -> default light)
  let savedTheme = read<Theme>(STORAGE_KEYS.THEME);
  if (!savedTheme) {
    const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    savedTheme = prefersDark ? 'dark' : 'light';
  }

  // 2. Apply theme to HTML root
  applyTheme(savedTheme);

  // 3. Bind toggle button event listener
  if (toggleBtn) {
    updateButtonState(toggleBtn, savedTheme);
    toggleBtn.addEventListener('click', () => {
      const currentTheme = document.documentElement.getAttribute('data-theme') as Theme;
      const nextTheme: Theme = currentTheme === 'dark' ? 'light' : 'dark';
      
      applyTheme(nextTheme);
      write(STORAGE_KEYS.THEME, nextTheme);
      updateButtonState(toggleBtn, nextTheme);
    });
  }

  // 4. Sync theme updates when storage changes in other tabs
  window.addEventListener('storage', (e) => {
    if (e.key === STORAGE_KEYS.THEME) {
      const theme = read<Theme>(STORAGE_KEYS.THEME) ?? 'light';
      applyTheme(theme);
      if (toggleBtn) updateButtonState(toggleBtn, theme);
    }
  });
}

function applyTheme(theme: Theme): void {
  document.documentElement.setAttribute('data-theme', theme);
}

function updateButtonState(btn: HTMLButtonElement, theme: Theme): void {
  btn.setAttribute('aria-pressed', String(theme === 'dark'));
  btn.setAttribute('aria-label', `Toggle dark mode (current: ${theme})`);
}
