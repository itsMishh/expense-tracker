import { apiPost } from '../data/db/api-client.js';
import { read, write, remove } from '../data/db/local-storage.js';
import { STORAGE_KEYS } from '../core/constants/constants.js';
import type { AuthSession } from '../core/types/index.js';

export function getSession(): AuthSession | null {
  return read<AuthSession>(STORAGE_KEYS.AUTH_SESSION);
}

export function isAuthenticated(): boolean {
  return getSession() !== null;
}

export function getCurrentUser(): string | null {
  return getSession()?.email ?? null;
}

export async function signup(email: string, password: string): Promise<AuthSession> {
  const session = await apiPost<AuthSession>('/auth/signup', { email, password });
  write(STORAGE_KEYS.AUTH_SESSION, session);
  return session;
}

export async function login(email: string, password: string): Promise<AuthSession> {
  const session = await apiPost<AuthSession>('/auth/login', { email, password });
  write(STORAGE_KEYS.AUTH_SESSION, session);
  return session;
}

export function logout(): void {
  remove(STORAGE_KEYS.AUTH_SESSION);
}
