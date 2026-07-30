import { isAuthenticated } from './auth.service.js';
import { PAGES } from '../core/constants/constants.js';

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
  return true;
}
