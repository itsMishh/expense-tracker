// Per-account localStorage.
//
// Custom categories are personal data that still lives in the browser rather than the
// backend, and so do budgets nobody has moved to their account yet (local-budgets.ts). localStorage is scoped to the origin, not to the signed-in
// account, so under a single shared key the next person to log in on this browser
// inherits the previous person's budgets and categories. Namespacing by account keeps
// each person's data to themselves — and, unlike clearing it on logout, keeps it there
// for them when they come back.
//
// Fails closed: with no session there is no account to attribute data to, so reads
// return null and writes are dropped rather than falling back to a shared key. Every
// caller runs behind requireAuth(), so that path should not come up in practice.
import { read, write } from './local-storage.js';
import { getSession } from '../../auth/auth.service.js';

/** The real localStorage key, for matching `storage` events from another tab. */
export function scopedKey(key: string): string | null {
  const email = getSession()?.email;
  return email ? `${key}:${email}` : null;
}

/**
 * Copies a pre-namespacing value under the current account's key, once.
 *
 * Data written before this module existed sits under the bare key, with nothing to say
 * whose it is. It is left in place, because on a shared browser the first account to
 * log in may not be the one that wrote it, and moving it would lose it for the owner.
 */
function adoptLegacyValue<T>(key: string, scoped: string): T | null {
  const legacy = read<T>(key);
  if (legacy !== null) write(scoped, legacy);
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
