/**
 * Anthropic's adapter (@ai-sdk/anthropic, pinned in package.json). Read
 * through Context7 on 4 November 2026: the provider reads ANTHROPIC_API_KEY
 * by itself; `providerOptions.anthropic.effort` takes low, medium, high,
 * xhigh or max; and `providerOptions.anthropic.cacheControl` of type
 * "ephemeral" on a part marks a five-minute cache breakpoint, whose reads
 * and writes come back on the step's usage. Sonnet 5.5 and Opus 5.5 always
 * think before answering, and thinking cannot be turned off, so the one
 * thinking option here is what comes back of it (below).
 *
 * The effort note is an effort-only system message with empty content and
 * `providerOptions.anthropic.effort`, which the provider sends as a
 * `role: "system"` message carrying `output_config.effort` and the
 * `mid-conversation-output-config-2026-07-01` beta (the installed provider's
 * own code and option notes, 4.0.96: "Sets the model effort from the next
 * user turn until a later message changes it. An effort-only system message
 * with empty content can appear first"). The claude-api skill's caching
 * notes, read on 4 November 2026: it changes the effort "without the
 * messages-cache invalidation that a top-level effort change causes", it
 * "can sit anywhere", and it works on Sonnet 5.5 and Haiku 5.5 with thinking
 * on. So the run's own effort is never set, and every question carries its
 * note.
 *
 * Every run on a model of RAHAT_BAR_NOTE_MODELS asks for Claude's progress
 * notes between lookups (`thinking: { type: "adaptive", display: "updates"
 * }`, read on 6 November 2026 in the claude-api skill and through Context7;
 * the installed provider adds the `thinking-display-updates-2026-08-18`
 * beta itself). Adaptive thinking is what these models run anyway, so only
 * what comes back changes: the notes arrive as reasoning parts, and the loop
 * hands each finished one to the socket (loop.ts). The thinking itself
 * stays hidden.
 */

import { anthropic } from "@ai-sdk/anthropic";
import { RAHAT_BAR_NOTE_MODELS } from "@/lib/ai-models";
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
  effortNote(effort) {
    if (!isEffort(effort)) throw new Error(`not an Anthropic effort: ${effort}`);
    return { role: "system", content: "", providerOptions: { anthropic: { effort } } };
  },
  cacheMark: { anthropic: { cacheControl: { type: "ephemeral" } } },
  runOptions(modelId) {
    return RAHAT_BAR_NOTE_MODELS.includes(modelId) ? { anthropic: { thinking: { type: "adaptive", display: "updates" } } } : undefined;
  },
};
