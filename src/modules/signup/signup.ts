import { signup, isAuthenticated } from '../../auth/auth.service.js';
import { initTheme } from '../../shared/utils/theme.utils.js';
import { PAGES } from '../../core/constants/constants.js';

function q<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id) as T | null;
  if (!el) throw new Error(`[signup] Missing element: #${id}`);
  return el;
}

const runInit = () => {
  if (isAuthenticated()) {
    window.location.href = PAGES.DASHBOARD;
    return;
  }

  const form  = q<HTMLFormElement>('signup-form');
  const email = q<HTMLInputElement>('input-email');
  const password = q<HTMLInputElement>('input-password');
  const errorEl = q<HTMLParagraphElement>('auth-error');
  const submitBtn = q<HTMLButtonElement>('btn-signup');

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

    if (!email.value.trim() || password.value.length < 8) {
      showError('A valid email and a password of at least 8 characters are required.');
      return;
    }

    submitBtn.disabled = true;
    submitBtn.textContent = 'Signing up…';
    try {
      await signup(email.value.trim(), password.value);
      window.location.href = PAGES.DASHBOARD;
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Sign up failed.');
      submitBtn.disabled = false;
      submitBtn.textContent = 'Sign up';
    }
  });

  initTheme();
};

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', runInit);
} else {
  runInit();
}
