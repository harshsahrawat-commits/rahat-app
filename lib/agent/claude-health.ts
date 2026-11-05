/**
 * Claude's health as Rahat's own questions show it: a circuit breaker
 * (docs/rahat-bar.md, section 3; the owner's choice of 5 November 2026, option
 * a). When Claude's service fails twice in a row, every question goes
 * straight to the backup for five minutes, so nobody waits for Claude's
 * retries first; then one question tries Claude again. If it answers, Claude
 * takes every question again; if it fails, the backup keeps them for another
 * five minutes. The questions themselves are the watch: no paid probe and no
 * vendor status page (the options the owner did not choose).
 *
 * Kept in the server's memory, so each running copy of Rahat's server (one
 * Vercel instance) learns it from its own questions, and a fresh one starts
 * with Claude. Nothing is stored: a wrong guess costs at most five minutes
 * of answers from the backup. The hand switch (backup.ts) still overrides it:
 * "only" sends every question to the backup, "off" keeps them all on Claude.
 *
 * Pure: the time is handed in.
 */

/** Failures in a row that send questions to the backup. */
export const FAILURES_TO_OPEN = 2;
/** How long questions go to the backup before one tries Claude again. */
export const OPEN_FOR_MS = 5 * 60_000;

/** How a question that tried Claude went for Claude's service. */
export type ClaudeResult = "answered" | "failed" | "unknown";

export type ClaudeHealth = {
  /** Whether this question skips Claude and goes to the backup; a false here may be the one question that tries Claude again. */
  skipClaude(now: Date): boolean;
  /** How the question that tried Claude went: answered (or stopped at the step stop), its service failed, or nothing learned (the person left, a fault of Rahat's). */
  report(result: ClaudeResult, now: Date): void;
};

export function claudeHealth(options: { failures?: number; openForMs?: number } = {}): ClaudeHealth {
  const toOpen = options.failures ?? FAILURES_TO_OPEN;
  const openFor = options.openForMs ?? OPEN_FOR_MS;
  let failures = 0;
  // While set, questions go to the backup until then.
  let openUntil: number | null = null;
  // When the one question trying Claude again, once the five minutes are
  // up, began. One that never reports (its server stopped) gives way to
  // another after five more minutes, so Claude is never skipped for good.
  let tryingSince: number | null = null;
  return {
    skipClaude(now) {
      if (openUntil === null) return false;
      const t = now.getTime();
      if (t < openUntil || (tryingSince !== null && t < tryingSince + openFor)) return true;
      tryingSince = t;
      return false;
    },
    report(result, now) {
      if (result === "answered") {
        failures = 0;
        openUntil = null;
      } else if (result === "failed") {
        failures += 1;
        if (tryingSince !== null || failures >= toOpen) openUntil = now.getTime() + openFor;
      }
      // Answered, failed or nothing learned (the person left): either way the
      // question trying Claude is over, and after nothing learned the next
      // question tries instead.
      tryingSince = null;
    },
  };
}
