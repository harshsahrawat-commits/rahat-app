import { describe, expect, it } from "vitest";
import { claudeHealth, OPEN_FOR_MS } from "./claude-health";

const T0 = new Date("2026-11-05T10:00:00Z");
const at = (ms: number) => new Date(T0.getTime() + ms);

describe("Claude's health, from Rahat's own questions", () => {
  it("keeps every question on Claude until its service fails twice in a row", () => {
    const health = claudeHealth();
    expect(health.skipClaude(T0)).toBe(false);
    health.report("failed", T0);
    expect(health.skipClaude(at(1000))).toBe(false);
    // An answer in between starts the count again.
    health.report("answered", at(1000));
    health.report("failed", at(2000));
    expect(health.skipClaude(at(3000))).toBe(false);
    health.report("failed", at(3000));
    expect(health.skipClaude(at(4000))).toBe(true);
  });

  it("sends every question to the backup for five minutes, then lets one question try Claude again", () => {
    const health = claudeHealth();
    health.report("failed", T0);
    health.report("failed", T0);
    expect(OPEN_FOR_MS).toBe(5 * 60_000);
    expect(health.skipClaude(at(OPEN_FOR_MS - 1))).toBe(true);
    // The one question that tries Claude; the others still go to the backup meanwhile.
    expect(health.skipClaude(at(OPEN_FOR_MS))).toBe(false);
    expect(health.skipClaude(at(OPEN_FOR_MS + 1000))).toBe(true);
    health.report("answered", at(OPEN_FOR_MS + 2000));
    expect(health.skipClaude(at(OPEN_FOR_MS + 3000))).toBe(false);
    expect(health.skipClaude(at(OPEN_FOR_MS + 4000))).toBe(false);
  });

  it("goes back to the backup for five more minutes when the question trying Claude fails", () => {
    const health = claudeHealth();
    health.report("failed", T0);
    health.report("failed", T0);
    expect(health.skipClaude(at(OPEN_FOR_MS))).toBe(false);
    health.report("failed", at(OPEN_FOR_MS + 1000));
    expect(health.skipClaude(at(2 * OPEN_FOR_MS))).toBe(true);
    expect(health.skipClaude(at(2 * OPEN_FOR_MS + 1000))).toBe(false);
  });

  it("lets the next question try Claude when the one trying it taught nothing, or never reported", () => {
    const health = claudeHealth();
    health.report("failed", T0);
    health.report("failed", T0);
    expect(health.skipClaude(at(OPEN_FOR_MS))).toBe(false);
    // The person left before Claude answered.
    health.report("unknown", at(OPEN_FOR_MS + 1000));
    expect(health.skipClaude(at(OPEN_FOR_MS + 2000))).toBe(false);
    // This one never reports: after five more minutes another question tries.
    expect(health.skipClaude(at(OPEN_FOR_MS + 3000))).toBe(true);
    expect(health.skipClaude(at(2 * OPEN_FOR_MS + 1999))).toBe(true);
    expect(health.skipClaude(at(2 * OPEN_FOR_MS + 2000))).toBe(false);
  });

  it("learns nothing from a question that left Claude unasked or taught nothing", () => {
    const health = claudeHealth();
    health.report("failed", T0);
    health.report("unknown", at(1000));
    health.report("failed", at(2000));
    expect(health.skipClaude(at(3000))).toBe(true);
  });

  it("takes its numbers from the caller, for a test or a later change", () => {
    const health = claudeHealth({ failures: 1, openForMs: 1000 });
    health.report("failed", T0);
    expect(health.skipClaude(at(999))).toBe(true);
    expect(health.skipClaude(at(1000))).toBe(false);
  });
});
