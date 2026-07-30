import { isAuthenticated } from './auth.service.js';
import { PAGES, STORAGE_KEYS } from '../core/constants/constants.js';

/**
 * Redirects to the login page if there's no active session.
 * Call as `if (!requireAuth()) return;` first thing in every protected page's init,
 * so the rest of init (which assumes a logged-in user) doesn't run.
 */
export function requireAuth(): boolean {
  if (!isAuthenticated()) {
    window.location.href = PAGES.LOGIN;
    return false;
  }
  // Logging out in one tab (or the session key otherwise disappearing) should kick
  // this tab back to login too, instead of leaving it silently "logged in" until its
  // next API call happens to 401.
  window.addEventListener('storage', (e) => {
    if (e.key === STORAGE_KEYS.AUTH_SESSION && !isAuthenticated()) {
      window.location.href = PAGES.LOGIN;
    }
  });
  return true;
}
