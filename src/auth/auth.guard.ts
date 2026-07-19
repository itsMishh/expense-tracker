import { isAuthenticated } from './auth.service.js';
import { PAGES } from '../core/constants/constants.js';

export function requireAuth(): void {
  if (!isAuthenticated()) {
    window.location.href = PAGES.DASHBOARD;
  }
}
