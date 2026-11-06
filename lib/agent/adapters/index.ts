/**
 * One adapter per model vendor, behind Rahat's socket (the owner's backbone
 * decision of 16 October 2026): what the socket needs from a vendor is a
 * model by its id, what sets the effort (for the run, or per question where
 * the vendor allows it), and the mark that ends a cached opening.
 * Anthropic's for Claude, and OpenAI's for the backup that answers when
 * Claude cannot (step 24 of the Rahat bar; the model is the race's pick,
 * RAHAT_BAR_BACKUP_MODEL in lib/ai-models.ts).
 */

import type { LanguageModel, SystemModelMessage } from "ai";
import { anthropicAdapter } from "./anthropic";
import { openaiAdapter } from "./openai";

export type Provider = "anthropic" | "openai";

/** The SDK's provider options (`ai` does not export the type by name). */
export type ProviderOptions = NonNullable<SystemModelMessage["providerOptions"]>;

export type Adapter = {
  provider: Provider;
  model(id: string): LanguageModel;
  /** Provider options that set the effort for a whole run. */
  effort(effort: string): ProviderOptions;
  /**
   * A message, placed before a question, that sets the effort from that
   * question on, where the vendor has one. Changing the run's own effort
   * from one question to the next throws away the cached chat; this does
   * not, so a chat keeps its cache while each question takes its own effort.
   */
  effortNote?(effort: string): SystemModelMessage;
  /** Marks the end of a cached part of the prompt; none where the vendor caches by itself. */
  cacheMark: ProviderOptions | undefined;
  /**
   * Provider options every run on this model takes, whatever its effort:
   * for Claude, its progress notes between lookups (anthropic.ts). None
   * where the vendor or the model has nothing to add.
   */
  runOptions?(modelId: string): ProviderOptions | undefined;
};

/** Two sets of provider options as one, vendor by vendor; either may be missing. */
export function withOptions(a: ProviderOptions | undefined, b: ProviderOptions | undefined): ProviderOptions | undefined {
  if (!a) return b;
  if (!b) return a;
  const both: ProviderOptions = { ...a };
  for (const [vendor, options] of Object.entries(b)) both[vendor] = { ...(a[vendor] ?? {}), ...options };
  return both;
}

export function adapterFor(provider: Provider): Adapter {
  return provider === "anthropic" ? anthropicAdapter : openaiAdapter;
}
