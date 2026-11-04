/**
 * What a question to Rahat cost: the tokens of every step added up, in the
 * four kinds Anthropic prices separately, and their price in US dollars.
 * Every run records both (`rahat_runs`, migration 20261104120000), by school
 * and person, so the race's report and the later economics session read real
 * figures rather than estimates (the owner's answer S, 4 November 2026).
 */

import type { LanguageModelUsage } from "ai";
import { CACHE_PRICES, MODEL_PRICES } from "@/lib/ai-models";

/** Tokens in the four kinds a run records. `input` is the uncached input only. */
export type RunUsage = { input: number; output: number; cacheRead: number; cacheWrite: number };

export const NO_USAGE: RunUsage = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };

const count = (n: number | undefined) => (typeof n === "number" && Number.isFinite(n) && n > 0 ? Math.round(n) : 0);

/**
 * One step's usage as the AI SDK reports it. The SDK's `inputTokens` counts
 * the cached tokens too, so the uncached part is its own figure, or what is
 * left once the cache's reads and writes are taken away.
 */
export function usageOf(u: LanguageModelUsage): RunUsage {
  const cacheRead = count(u.inputTokenDetails?.cacheReadTokens);
  const cacheWrite = count(u.inputTokenDetails?.cacheWriteTokens);
  const uncached = u.inputTokenDetails?.noCacheTokens;
  const input = typeof uncached === "number" ? count(uncached) : Math.max(0, count(u.inputTokens) - cacheRead - cacheWrite);
  return { input, output: count(u.outputTokens), cacheRead, cacheWrite };
}

export function addUsage(a: RunUsage, b: RunUsage): RunUsage {
  return {
    input: a.input + b.input,
    output: a.output + b.output,
    cacheRead: a.cacheRead + b.cacheRead,
    cacheWrite: a.cacheWrite + b.cacheWrite,
  };
}

/** Whether Rahat knows this model's price; the bar runs only models it does. */
export function isPriced(model: string): boolean {
  return MODEL_PRICES[model] !== undefined && CACHE_PRICES[model] !== undefined;
}

/**
 * The cost in US dollars, to the six decimal places `rahat_runs.cost_usd`
 * keeps. Throws for a model with no price, which a test rules out for every
 * model the bar can run.
 */
export function costUsd(model: string, u: RunUsage): number {
  const price = MODEL_PRICES[model];
  const cache = CACHE_PRICES[model];
  if (!price || !cache) throw new Error(`no price for ${model}`);
  const dollars = (u.input * price.in + u.output * price.out + u.cacheRead * cache.read + u.cacheWrite * cache.write) / 1_000_000;
  return Math.round(dollars * 1_000_000) / 1_000_000;
}
