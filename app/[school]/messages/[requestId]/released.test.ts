import { describe, expect, it } from "vitest";
import { clearReleased, justReleased, markReleased, RELEASED_FOR_MS } from "./released";

/** The note that keeps the conversation page from handling a message the person has just put back. */

function memory() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
}

describe("letting a department's message go", () => {
  it("holds for a few seconds, for that message only, however often it is read", () => {
    const s = memory();
    markReleased("r1", 1_000, s);
    expect(justReleased("r2", 2_000, s)).toBe(false);
    expect(justReleased("r1", 2_000, s)).toBe(true);
    expect(justReleased("r1", 2_000, s)).toBe(true);
  });

  it("lapses, and can be taken back", () => {
    const s = memory();
    markReleased("r1", 1_000, s);
    expect(justReleased("r1", 1_000 + RELEASED_FOR_MS, s)).toBe(false);
    markReleased("r1", 1_000, s);
    clearReleased("r1", s);
    expect(justReleased("r1", 1_500, s)).toBe(false);
  });

  it("goes without when there is no storage, or it refuses", () => {
    expect(justReleased("r1", 1_000, null)).toBe(false);
    const refusing = { getItem: () => { throw new Error("no"); }, setItem: () => { throw new Error("no"); }, removeItem: () => { throw new Error("no"); } };
    expect(() => markReleased("r1", 1_000, refusing)).not.toThrow();
    expect(justReleased("r1", 1_000, refusing)).toBe(false);
  });
});
