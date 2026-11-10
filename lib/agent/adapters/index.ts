/**
 * One adapter per model vendor, behind Rahat's socket (the owner's backbone
 * decision of 16 October 2026): what the socket needs from a vendor is a
 * model by its id, what sets the effort (for the run, or per question where
 * the vendor allows it), and the mark that ends a cached opening.
 * Anthropic's for Claude is the only one: Rahat uses Anthropic's models
 * alone, with no backup, since the owner's decision of 10 November 2026
 * (OpenAI's adapter, which answered when Claude could not, was removed
 * then; docs/rahat-bar.md, section 3).
 */

import type { LanguageModel, SystemModelMessage } from "ai";
import { anthropicAdapter } from "./anthropic";

export type Provider = "anthropic";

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
};

const ADAPTERS: Record<Provider, Adapter> = { anthropic: anthropicAdapter };

export function adapterFor(provider: Provider): Adapter {
  return ADAPTERS[provider];
}
