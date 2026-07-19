export function isAuthenticated(): boolean {
  return true;
}

export function getCurrentUser(): null {
  return null;
}

export function login(_credentials: unknown): Promise<never> {
  return Promise.reject(new Error('Auth not implemented yet.'));
}

export function logout(): void {}
