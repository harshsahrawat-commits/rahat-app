import { describe, expect, it } from "vitest";
import { RAHAT_BAR_MODEL } from "@/lib/ai-models";
import { addUsage, costUsd, isPriced, NO_USAGE, usageOf } from "./cost";

const sdkUsage = (o: { total?: number; noCache?: number; read?: number; write?: number; out?: number }) => ({
  inputTokens: o.total,
  inputTokenDetails: { noCacheTokens: o.noCache, cacheReadTokens: o.read, cacheWriteTokens: o.write },
  outputTokens: o.out,
  outputTokenDetails: { textTokens: o.out, reasoningTokens: undefined },
  totalTokens: undefined,
});

describe("what a question cost", () => {
  it("keeps the uncached input apart from the cache's reads and writes", () => {
    expect(usageOf(sdkUsage({ total: 12_000, noCache: 2000, read: 9000, write: 1000, out: 400 }))).toEqual({
      input: 2000,
      output: 400,
      cacheRead: 9000,
      cacheWrite: 1000,
    });
  });

  it("works the uncached input out when the vendor gives only the total", () => {
    expect(usageOf(sdkUsage({ total: 12_000, read: 9000, write: 1000, out: 400 })).input).toBe(2000);
    expect(usageOf(sdkUsage({})).input).toBe(0);
  });

  it("adds steps up", () => {
    const one = { input: 1, output: 2, cacheRead: 3, cacheWrite: 4 };
    expect(addUsage(addUsage(NO_USAGE, one), one)).toEqual({ input: 2, output: 4, cacheRead: 6, cacheWrite: 8 });
  });

  it("prices Sonnet 5.5 at US$2 in, US$10 out, US$0.10 a cache read and US$2.50 a cache write per million", () => {
    expect(costUsd("claude-sonnet-5-5", { input: 1_000_000, output: 0, cacheRead: 0, cacheWrite: 0 })).toBe(2);
    expect(costUsd("claude-sonnet-5-5", { input: 0, output: 1_000_000, cacheRead: 0, cacheWrite: 0 })).toBe(10);
    expect(costUsd("claude-sonnet-5-5", { input: 0, output: 0, cacheRead: 1_000_000, cacheWrite: 0 })).toBe(0.1);
    expect(costUsd("claude-sonnet-5-5", { input: 0, output: 0, cacheRead: 0, cacheWrite: 1_000_000 })).toBe(2.5);
    // A typical counting question: about six cents.
    expect(costUsd("claude-sonnet-5-5", { input: 12_000, output: 2000, cacheRead: 40_000, cacheWrite: 10_000 })).toBe(0.073);
  });

  it("keeps six decimal places, as the run's record does", () => {
    expect(costUsd("claude-sonnet-5-5", { input: 1, output: 1, cacheRead: 1, cacheWrite: 1 })).toBe(0.000015);
  });

  it("knows the price of the bar's model, and refuses a model it has no price for", () => {
    expect(isPriced(RAHAT_BAR_MODEL)).toBe(true);
    expect(isPriced("claude-fable-5-1")).toBe(false);
    expect(() => costUsd("made-up-model", NO_USAGE)).toThrow(/no price/);
  });
});
