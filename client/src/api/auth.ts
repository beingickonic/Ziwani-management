export type UserRole =
  | 'ADMIN'
  | 'MANAGER'
  | 'WORKER'
  | 'DISPATCHER'
  | 'DRIVER'
  | 'CUSTOMER';

const ROLE_LABELS: Record<UserRole, string> = {
  ADMIN: 'Admin',
  MANAGER: 'Manager',
  WORKER: 'Worker',
  DISPATCHER: 'Dispatcher',
  DRIVER: 'Driver',
  CUSTOMER: 'Customer',
};

export function formatRoleLabel(role: UserRole): string {
  return ROLE_LABELS[role];
}

export interface AuthUser {
  id: string;
  fullName: string;
  role: UserRole;
  mustChangePassword?: boolean;
}

export interface LoginResponse {
  user: AuthUser;
}

export type AuthErrorCode =
  | 'INVALID_CREDENTIALS'
  | 'ACCOUNT_LOCKED'
  | 'ACCOUNT_PENDING'
  | 'ACCOUNT_DISABLED'
  | 'NETWORK';

export class AuthError extends Error {
  readonly code: AuthErrorCode;
  readonly attemptsRemaining?: number;

  constructor(code: AuthErrorCode, message: string, attemptsRemaining?: number) {
    super(message);
    this.name = 'AuthError';
    this.code = code;
    this.attemptsRemaining = attemptsRemaining;
  }
}

interface ServerErrorBody {
  code?: AuthErrorCode | string;
  message?: string;
  attemptsRemaining?: number;
}

export async function login(email: string, password: string): Promise<LoginResponse> {
  let response: Response;
  try {
    response = await fetch('/api/auth/login', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ email, password }),
    });
  } catch {
    throw new AuthError('NETWORK', 'Network error.');
  }

  if (!response.ok) {
    let body: ServerErrorBody = {};
    try {
      body = (await response.json()) as ServerErrorBody;
    } catch {
      // Ignore non-JSON error responses.
    }

    const code = body.code;
    if (
      code === 'INVALID_CREDENTIALS' ||
      code === 'ACCOUNT_LOCKED' ||
      code === 'ACCOUNT_PENDING' ||
      code === 'ACCOUNT_DISABLED'
    ) {
      throw new AuthError(code, body.message ?? code, body.attemptsRemaining);
    }

    throw new AuthError('NETWORK', body.message ?? 'Request failed.');
  }

  return (await response.json()) as LoginResponse;
}

export async function fetchCurrentUser(): Promise<AuthUser | null> {
  const response = await fetch('/api/auth/me', {
    method: 'GET',
    credentials: 'include',
  });

  if (response.status === 401) {
    return null;
  }

  if (!response.ok) {
    throw new Error('Failed to load session.');
  }

  const body = (await response.json()) as { user: AuthUser };
  return body.user;
}

export async function logoutRequest(): Promise<void> {
  await fetch('/api/auth/logout', {
    method: 'POST',
    credentials: 'include',
  });
}
