// Thin fetch wrapper for the Spring Boot backend. Attaches the JWT (if present) to
// every request; /api/auth/** ignores it, /api/transactions/** requires it.
import { read, remove } from './local-storage.js';
import { STORAGE_KEYS, API_ORIGIN, PAGES } from '../../core/constants/constants.js';
import type { AuthSession } from '../../core/types/index.js';

const API_BASE = `${API_ORIGIN}/api`;

function authHeader(): Record<string, string> {
  const session = read<AuthSession>(STORAGE_KEYS.AUTH_SESSION);
  return session?.token ? { Authorization: `Bearer ${session.token}` } : {};
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: {
      'Content-Type': 'application/json',
      ...authHeader(),
    },
    ...options,
  });

  // /api/auth/** returns 401 for a plain wrong-password login attempt — that's a normal,
  // expected failure, not a dead session. Only treat 401 as "your token died" on endpoints
  // that actually required the token in the first place.
  if (res.status === 401 && !path.startsWith('/auth/')) {
    remove(STORAGE_KEYS.AUTH_SESSION);
    if (!window.location.pathname.endsWith(PAGES.LOGIN)) {
      window.location.href = PAGES.LOGIN;
    }
    throw new Error('Session expired — please log in again.');
  }

  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const body = await res.json();
      if (body?.error) message = body.error;
    } catch {
      // response body wasn't JSON — fall back to the generic message above.
    }
    throw new Error(message);
  }
  if (res.status === 204) {
    return undefined as T;
  }
  return res.json() as Promise<T>;
}

export const apiGet    = <T>(path: string): Promise<T> => request<T>(path);
export const apiPost   = <T>(path: string, body: unknown): Promise<T> => request<T>(path, { method: 'POST', body: JSON.stringify(body) });
export const apiPut    = <T>(path: string, body: unknown): Promise<T> => request<T>(path, { method: 'PUT', body: JSON.stringify(body) });
export const apiDelete = <T>(path: string): Promise<T> => request<T>(path, { method: 'DELETE' });
