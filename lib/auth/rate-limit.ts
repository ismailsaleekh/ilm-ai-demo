// In-memory fixed-window rate limiter for the credentials sign-in path.
//
// Purpose: blunt online password-guessing. This is a single-process limiter —
// adequate for the demo and local dev. A production deployment behind multiple
// instances would back this with a shared store (e.g. Redis); that is noted as
// a known limitation, not a gap in this capability.
//
// Pure and DB-free.

const WINDOW_MS = 15 * 60 * 1000; // 15 minutes
const MAX_ATTEMPTS = 10; // per identifier per window

type Bucket = { count: number; resetAt: number };
const buckets = new Map<string, Bucket>();

/**
 * Record one sign-in attempt for `identifier` (e.g. an email). Returns
 * `{ allowed: false }` once the identifier exceeds MAX_ATTEMPTS within the
 * current window, otherwise `{ allowed: true }`.
 */
export function rateLimitSignIn(identifier: string): { allowed: boolean } {
  const key = identifier.toLowerCase();
  const now = Date.now();
  const bucket = buckets.get(key);

  if (!bucket || now >= bucket.resetAt) {
    buckets.set(key, { count: 1, resetAt: now + WINDOW_MS });
    return { allowed: true };
  }

  bucket.count += 1;
  return { allowed: bucket.count <= MAX_ATTEMPTS };
}

/** Clear a successful identifier's bucket so a valid login resets the count. */
export function clearRateLimit(identifier: string): void {
  buckets.delete(identifier.toLowerCase());
}

/** Test seam: drop all buckets. */
export function resetRateLimiter(): void {
  buckets.clear();
}

export const RATE_LIMIT_WINDOW_MS = WINDOW_MS;
export const RATE_LIMIT_MAX_ATTEMPTS = MAX_ATTEMPTS;
