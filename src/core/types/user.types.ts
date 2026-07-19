export type UserRole = 'owner' | 'viewer';

export interface User {
  id: string;
  displayName: string;
  email: string;
  role: UserRole;
  createdAt: string;
  lastLoginAt?: string;
}

export interface AuthSession {
  userId: string;
  token: string;
  expiresAt: string;
}
