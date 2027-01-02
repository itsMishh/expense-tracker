// Per-account localStorage.
//
// Budgets and custom categories are personal data that still lives in the browser
// rather than the backend. localStorage is scoped to the origin, not to the signed-in
// account, so under a single shared key the next person to log in on this browser
// inherits the previous person's budgets and categories. Namespacing by account keeps
// each person's data to themselves — and, unlike clearing it on logout, keeps it there
// for them when they come back.
//
// Fails closed: with no session there is no account to attribute data to, so reads
// return null and writes are dropped rather than falling back to a shared key. Every
// caller runs behind requireAuth(), so that path should not come up in practice.
import { read, write, remove } from './local-storage.js';
import { getSession } from '../../auth/auth.service.js';

/** The real localStorage key, for matching `storage` events from another tab. */
export function scopedKey(key: string): string | null {
  const email = getSession()?.email;
  return email ? `${key}:${email}` : null;
}

/**
 * Moves a pre-namespacing value under the current account's key, once.
 *
 * Data written before this module existed sits under the bare key. The account
 * that finds it is the one that has been using this browser, so it adopts it —
 * otherwise budgets saved before the upgrade would look deleted.
 */
function adoptLegacyValue<T>(key: string, scoped: string): T | null {
  const legacy = read<T>(key);
  if (legacy === null) return null;
  write(scoped, legacy);
  remove(key);
  return legacy;
}

export function readScoped<T>(key: string): T | null {
  const scoped = scopedKey(key);
  if (!scoped) return null;

  const value = read<T>(scoped);
  if (value !== null) return value;
  return adoptLegacyValue<T>(key, scoped);
}

export function writeScoped<T>(key: string, value: T): boolean {
  const scoped = scopedKey(key);
  if (!scoped) {
    console.warn(`[storage] No active session — refusing to write "${key}" to shared storage`);
    return false;
  }
  return write(scoped, value);
}
