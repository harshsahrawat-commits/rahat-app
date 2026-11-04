/**
 * Anthropic's adapter (@ai-sdk/anthropic, pinned in package.json). Read
 * through Context7 on 4 November 2026: the provider reads ANTHROPIC_API_KEY
 * by itself; `providerOptions.anthropic.effort` takes low, medium, high,
 * xhigh or max; and `providerOptions.anthropic.cacheControl` of type
 * "ephemeral" on a part marks a five-minute cache breakpoint, whose reads
 * and writes come back on the step's usage. Sonnet 5.5 and Opus 5.5 always
 * think before answering, and thinking cannot be turned off, so there is no
 * thinking option here.
 */

import { anthropic } from "@ai-sdk/anthropic";
import type { Adapter } from "./index";

const EFFORTS = ["low", "medium", "high", "xhigh", "max"] as const;
type Effort = (typeof EFFORTS)[number];

function isEffort(value: string): value is Effort {
  return (EFFORTS as readonly string[]).includes(value);
}

export const anthropicAdapter: Adapter = {
  provider: "anthropic",
  model: (id) => anthropic(id),
  effort(effort) {
    if (!isEffort(effort)) throw new Error(`not an Anthropic effort: ${effort}`);
    return { anthropic: { effort } };
  },
  cacheMark: { anthropic: { cacheControl: { type: "ephemeral" } } },
};
