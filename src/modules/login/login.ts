import { login, isAuthenticated } from '../../auth/auth.service.js';
import { initTheme } from '../../shared/utils/theme.utils.js';
import { PAGES } from '../../core/constants/constants.js';

function q<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id) as T | null;
  if (!el) throw new Error(`[login] Missing element: #${id}`);
  return el;
}

const runInit = () => {
  // Already logged in? Skip straight to the app.
  if (isAuthenticated()) {
    window.location.href = PAGES.DASHBOARD;
    return;
  }

  const form  = q<HTMLFormElement>('login-form');
  const email = q<HTMLInputElement>('input-email');
  const password = q<HTMLInputElement>('input-password');
  const errorEl = q<HTMLParagraphElement>('auth-error');
  const submitBtn = q<HTMLButtonElement>('btn-login');

  function showError(msg: string): void {
    errorEl.textContent = msg;
    errorEl.hidden = false;
  }

  function hideError(): void {
    errorEl.hidden = true;
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    hideError();

    if (!email.value.trim() || !password.value) {
      showError('Email and password are required.');
      return;
    }

    submitBtn.disabled = true;
    submitBtn.textContent = 'Logging in…';
    try {
      await login(email.value.trim(), password.value);
      window.location.href = PAGES.DASHBOARD;
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Login failed.');
      submitBtn.disabled = false;
      submitBtn.textContent = 'Log in';
    }
  });

  initTheme();
};

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', runInit);
} else {
  runInit();
}
