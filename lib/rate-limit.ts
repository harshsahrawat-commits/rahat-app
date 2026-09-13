/**
 * In-memory sliding-window rate limiter.
 *
 * Returned by `createRateLimiter` is an object you call once per request
 * with a string key (e.g. user.id, IP address). Each key has its own
 * window. Within that window, up to `max` calls return ok; the (max+1)-th
 * returns ok=false with `retryAfterMs` until the oldest in-window call
 * expires.
 *
 * SCOPE / PRODUCTION NOTE:
 *   This is process-local. On Vercel, each serverless instance maintains
 *   its own counters — so on a multi-region deploy or a cold-started new
 *   instance, the limit is per-instance, not global. For V1 alpha at <100
 *   users on a single Vercel region (bom1), this is fine. Before scaling
 *   horizontally, swap the storage for a real KV (Vercel KV / Upstash).
 *
 * This intentionally has no Next.js or HTTP coupling — the route handler
 * decides what to do with the result (return 429, set Retry-After, etc.).
 */

export type RateLimitConfig = {
  /** Window size in milliseconds. */
  windowMs: number;
  /** Maximum allowed calls per key per window. */
  max: number;
};

export type RateLimitResult =
  | { ok: true; remaining: number }
  | { ok: false; retryAfterMs: number };

export type RateLimiter = {
  /** Check + record a call for this key. Returns whether the call is allowed. */
  check: (key: string) => RateLimitResult;
  /**
   * Roll back the most recently recorded call for this key. Use when a request
   * was admitted (check() recorded a slot) but then failed for a reason that
   * isn't the caller's fault (e.g. an upstream 502) — so a genuine retry isn't
   * locked out while bursts are still blocked at admission time.
   */
  forget: (key: string) => void;
  /** Test helper — clears all in-memory state. */
  reset: () => void;
};

// Once a limiter has accumulated this many keys, prune anything whose entire
// window has passed. Tuned to be cheap to run yet bounded enough that a long-
// running process doesn't grow without bound.
const PRUNE_THRESHOLD = 256;

export function createRateLimiter(config: RateLimitConfig): RateLimiter {
  // Each key stores the timestamps of every still-in-window call, oldest first.
  // Sliding window (not fixed-bucket) so an attacker can't burst at the edge
  // of a window to get 2*max calls in 1ms.
  const windows = new Map<string, number[]>();

  function pruneStale(now: number) {
    if (windows.size < PRUNE_THRESHOLD) return;
    for (const [key, timestamps] of windows) {
      const fresh = timestamps.filter((t) => now - t < config.windowMs);
      if (fresh.length === 0) windows.delete(key);
      else if (fresh.length !== timestamps.length) windows.set(key, fresh);
    }
  }

  return {
    check(key: string): RateLimitResult {
      const now = Date.now();
      const existing = windows.get(key) ?? [];
      // Drop timestamps that have aged out of the window.
      const fresh = existing.filter((t) => now - t < config.windowMs);

      if (fresh.length >= config.max) {
        const oldest = fresh[0]!;
        const retryAfterMs = config.windowMs - (now - oldest);
        // Save the pruned list back so we don't repeatedly re-filter old entries.
        if (fresh.length !== existing.length) windows.set(key, fresh);
        return { ok: false, retryAfterMs };
      }

      fresh.push(now);
      windows.set(key, fresh);
      pruneStale(now);

      return { ok: true, remaining: config.max - fresh.length };
    },
    forget(key: string): void {
      const timestamps = windows.get(key);
      if (!timestamps || timestamps.length === 0) return;
      // Pop the slot this caller just recorded so a forgiven failure doesn't
      // count against the window.
      timestamps.pop();
      if (timestamps.length === 0) windows.delete(key);
      else windows.set(key, timestamps);
    },
    reset() {
      windows.clear();
    },
  };
}
