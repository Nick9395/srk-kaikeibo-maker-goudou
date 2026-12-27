export const ACCOUNT_FAIL_LIMIT = 7;
export const ACCOUNT_LOCK_MS = 15 * 60 * 1000;
export const IP_FAIL_LIMIT = 20;
export const IP_WINDOW_MS = 15 * 60 * 1000;
export const IP_BLOCK_MS = 15 * 60 * 1000;
export const CODE_FAIL_LIMIT = 7;
export const CODE_LOCK_MS = 15 * 60 * 1000;
export const CODE_TTL_MS = 10 * 60 * 1000;
export const INVITE_TTL_MS = 14 * 24 * 60 * 60 * 1000;
export const RESET_TTL_MS = 60 * 60 * 1000;
export const SESSION_IDLE_MS = 8 * 60 * 60 * 1000;
export const SESSION_MAX_MS = 12 * 60 * 60 * 1000;
export const OPERATOR_SESSION_MS = 4 * 60 * 60 * 1000;
export const USER_LIMIT = 10;
export const ROLE_LIMITS = {
  contractor: 1,
  tax_accountant: 1,
  staff: 4,
  viewer: 4,
} as const;

export type Role = keyof typeof ROLE_LIMITS;

export function isExpired(expiresAt: Date, now = new Date()): boolean {
  return expiresAt.getTime() <= now.getTime();
}

export function isLocked(lockedUntil: Date | null | undefined, now = new Date()): boolean {
  return Boolean(lockedUntil && lockedUntil.getTime() > now.getTime());
}

export function nextLockUntil(
  failCount: number,
  limit: number,
  lockMs: number,
  now = new Date(),
): Date | null {
  if (failCount >= limit) {
    return new Date(now.getTime() + lockMs);
  }
  return null;
}

export function shouldBlockIp(failureCount: number): boolean {
  return failureCount >= IP_FAIL_LIMIT;
}

export function sessionExpired(input: {
  createdAt: Date;
  lastActiveAt: Date | null;
  now?: Date;
}): boolean {
  const now = input.now ?? new Date();
  if (now.getTime() - input.createdAt.getTime() >= SESSION_MAX_MS) {
    return true;
  }
  const lastActive = input.lastActiveAt ?? input.createdAt;
  return now.getTime() - lastActive.getTime() >= SESSION_IDLE_MS;
}

export function operatorSessionExpired(expiresAt: Date, now = new Date()): boolean {
  return expiresAt.getTime() <= now.getTime();
}
