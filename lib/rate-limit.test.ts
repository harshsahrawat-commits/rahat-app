import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { createRateLimiter } from "./rate-limit";

describe("createRateLimiter", () => {
  beforeEach(() => {
    // All timer-sensitive tests run against a frozen clock so they're
    // deterministic — no flakes when CI is under load.
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-05-03T12:00:00Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("allows calls up to `max` within the window", () => {
    const limiter = createRateLimiter({ windowMs: 1000, max: 3 });
    expect(limiter.check("user-1")).toEqual({ ok: true, remaining: 2 });
    expect(limiter.check("user-1")).toEqual({ ok: true, remaining: 1 });
    expect(limiter.check("user-1")).toEqual({ ok: true, remaining: 0 });
  });

  it("forget() rolls back the most recently recorded call", () => {
    const limiter = createRateLimiter({ windowMs: 1000, max: 1 });
    // Admit one call (records the slot); the second is blocked.
    expect(limiter.check("user-1").ok).toBe(true);
    expect(limiter.check("user-1").ok).toBe(false);
    // Forgive the recorded call → the budget is available again.
    limiter.forget("user-1");
    expect(limiter.check("user-1").ok).toBe(true);
  });

  it("forget() on an unknown key is a no-op", () => {
    const limiter = createRateLimiter({ windowMs: 1000, max: 1 });
    expect(() => limiter.forget("never-seen")).not.toThrow();
    expect(limiter.check("never-seen").ok).toBe(true);
  });

  it("rejects the (max+1)-th call with a positive retryAfterMs", () => {
    const limiter = createRateLimiter({ windowMs: 1000, max: 3 });
    limiter.check("user-1");
    limiter.check("user-1");
    limiter.check("user-1");

    const result = limiter.check("user-1");
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.retryAfterMs).toBeGreaterThan(0);
      expect(result.retryAfterMs).toBeLessThanOrEqual(1000);
    }
  });

  it("isolates counts per key (one user's spam doesn't affect another)", () => {
    const limiter = createRateLimiter({ windowMs: 1000, max: 1 });
    expect(limiter.check("user-A").ok).toBe(true);
    expect(limiter.check("user-A").ok).toBe(false);
    // user-B is fresh, untouched.
    expect(limiter.check("user-B").ok).toBe(true);
  });

  it("allows the call again after the window has fully passed", () => {
    const limiter = createRateLimiter({ windowMs: 1000, max: 1 });
    expect(limiter.check("user-1").ok).toBe(true);
    expect(limiter.check("user-1").ok).toBe(false);

    // Advance just past the window.
    vi.advanceTimersByTime(1001);
    expect(limiter.check("user-1").ok).toBe(true);
  });

  it("uses a sliding window (not a fixed bucket) — calls drop off individually", () => {
    const limiter = createRateLimiter({ windowMs: 1000, max: 2 });

    limiter.check("user-1"); // t=0
    vi.advanceTimersByTime(600);
    limiter.check("user-1"); // t=600

    // Both still in window; the third call rejects.
    expect(limiter.check("user-1").ok).toBe(false);

    // Advance to t=1001 — the first call (t=0) ages out, the second (t=600)
    // stays. So one call should now be allowed.
    vi.advanceTimersByTime(401);
    expect(limiter.check("user-1").ok).toBe(true);
    // But the next is over the limit again (the t=600 + t=1001 calls fill it).
    expect(limiter.check("user-1").ok).toBe(false);
  });

  it("retryAfterMs reflects when the oldest in-window call ages out", () => {
    const limiter = createRateLimiter({ windowMs: 1000, max: 1 });
    limiter.check("user-1"); // t=0
    vi.advanceTimersByTime(300);

    const result = limiter.check("user-1");
    expect(result.ok).toBe(false);
    if (!result.ok) {
      // 1000ms window, 300ms elapsed — should retry in ~700ms.
      expect(result.retryAfterMs).toBe(700);
    }
  });

  it("reset() clears all state across all keys", () => {
    const limiter = createRateLimiter({ windowMs: 1000, max: 1 });
    limiter.check("user-1");
    limiter.check("user-2");
    expect(limiter.check("user-1").ok).toBe(false);

    limiter.reset();

    expect(limiter.check("user-1").ok).toBe(true);
    expect(limiter.check("user-2").ok).toBe(true);
  });

  it("counts max in any rolling windowMs interval (the sliding-window guarantee)", () => {
    // Demonstrates the key sliding-window semantic: at any moment, no more
    // than `max` calls can have happened in the preceding `windowMs`.
    // A fixed-bucket implementation would let an attacker burst max at
    // t=window-1 and max again at t=window+1 (2*max in 2ms). This doesn't.
    const limiter = createRateLimiter({ windowMs: 1000, max: 3 });

    // 3 calls bunched up early.
    limiter.check("attacker"); // t=0
    limiter.check("attacker"); // t=0
    limiter.check("attacker"); // t=0

    // Just before window expires — still 3 in last 1000ms, must reject.
    vi.advanceTimersByTime(999);
    expect(limiter.check("attacker").ok).toBe(false);

    // First call ages out at t=1000. At t=1001, 2 calls are still in window
    // (the second and third t=0s are still within the rolling 1000ms — they
    // happened 1001ms ago which is just outside, so actually all 3 age out).
    vi.advanceTimersByTime(2);
    // All three original calls are now > 1000ms old, so all age out.
    expect(limiter.check("attacker").ok).toBe(true); // first new call → 1 in window
    expect(limiter.check("attacker").ok).toBe(true); // 2 in window
    expect(limiter.check("attacker").ok).toBe(true); // 3 in window (at limit)
    expect(limiter.check("attacker").ok).toBe(false); // 4th rejects
  });

});
