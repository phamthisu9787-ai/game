/**
 * Brute-force protection & temporary lockout guard for authentication endpoints.
 */

interface AttemptRecord {
  failures: number;
  lockoutCount: number;
  lockedUntil: number;
  windowStart: number;
  lastSeen: number;
}

export interface LockoutCheckResult {
  allowed: boolean;
  retryAfterSec: number;
  remainingAttempts: number;
  message?: string;
}

export function formatLockoutDuration(sec: number): string {
  const safe = Math.max(1, Math.ceil(sec));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  if (m > 0 && s > 0) return `${m} phút ${s} giây`;
  if (m > 0) return `${m} phút`;
  return `${s} giây`;
}

export class LoginLockoutGuard {
  private buckets = new Map<string, AttemptRecord>();
  private lastPruneAt = 0;

  private prune(now: number): void {
    if (now - this.lastPruneAt < 60_000) return;
    this.lastPruneAt = now;
    const expireBefore = now - 60 * 60 * 1000;
    for (const [key, rec] of this.buckets.entries()) {
      if (rec.lockedUntil < now && rec.lastSeen < expireBefore) {
        this.buckets.delete(key);
      }
    }
  }

  public check(key: string, maxFailures: number, windowMs: number): LockoutCheckResult {
    const now = Date.now();
    this.prune(now);
    const rec = this.buckets.get(key);
    if (!rec) {
      return { allowed: true, retryAfterSec: 0, remainingAttempts: maxFailures };
    }
    if (rec.lockedUntil > now) {
      const retryAfterSec = Math.ceil((rec.lockedUntil - now) / 1000);
      return {
        allowed: false,
        retryAfterSec,
        remainingAttempts: 0,
        message: `Tạm khóa do nhập sai quá nhiều lần. Vui lòng thử lại sau ${formatLockoutDuration(retryAfterSec)}.`,
      };
    }
    if (now - rec.windowStart > windowMs) {
      rec.failures = 0;
      rec.windowStart = now;
    }
    return {
      allowed: true,
      retryAfterSec: 0,
      remainingAttempts: Math.max(0, maxFailures - rec.failures),
    };
  }

  public recordFailure(
    key: string,
    maxFailures: number,
    windowMs: number,
    baseLockoutMs: number,
    maxLockoutMs: number
  ): { lockedNow: boolean; retryAfterSec: number; remainingAttempts: number } {
    const now = Date.now();
    let rec = this.buckets.get(key);
    if (!rec) {
      rec = {
        failures: 0,
        lockoutCount: 0,
        lockedUntil: 0,
        windowStart: now,
        lastSeen: now,
      };
      this.buckets.set(key, rec);
    }
    if (now - rec.windowStart > windowMs) {
      rec.failures = 0;
      rec.windowStart = now;
    }
    rec.failures += 1;
    rec.lastSeen = now;

    if (rec.failures >= maxFailures) {
      rec.lockoutCount += 1;
      rec.failures = 0;
      rec.windowStart = now;
      const mult = Math.pow(2, Math.min(3, rec.lockoutCount - 1));
      const lockMs = Math.min(maxLockoutMs, baseLockoutMs * mult);
      rec.lockedUntil = now + lockMs;
      return {
        lockedNow: true,
        retryAfterSec: Math.ceil(lockMs / 1000),
        remainingAttempts: 0,
      };
    }

    return {
      lockedNow: false,
      retryAfterSec: 0,
      remainingAttempts: Math.max(0, maxFailures - rec.failures),
    };
  }

  public clear(key: string): void {
    this.buckets.delete(key);
  }
}

export const authLockoutGuard = new LoginLockoutGuard();

export const LOGIN_SECURITY_POLICY = {
  USER_MAX_FAILURES: 5,
  USER_WINDOW_MS: 10 * 60 * 1000,
  USER_BASE_LOCKOUT_MS: 5 * 60 * 1000,
  USER_MAX_LOCKOUT_MS: 30 * 60 * 1000,
  IP_MAX_FAILURES: 10,
  IP_WINDOW_MS: 10 * 60 * 1000,
  IP_BASE_LOCKOUT_MS: 5 * 60 * 1000,
  IP_MAX_LOCKOUT_MS: 30 * 60 * 1000,
  ADMIN_MAX_FAILURES: 5,
  ADMIN_WINDOW_MS: 15 * 60 * 1000,
  ADMIN_BASE_LOCKOUT_MS: 10 * 60 * 1000,
  ADMIN_MAX_LOCKOUT_MS: 60 * 60 * 1000,
} as const;
