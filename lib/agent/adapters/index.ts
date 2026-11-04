/**
 * One adapter per model vendor, behind Rahat's socket (the owner's backbone
 * decision of 16 October 2026): what the socket needs from a vendor is a
 * model by its id, the provider options that set the effort, and the mark
 * that ends a cached opening. Anthropic's is built now; OpenAI's, the
 * backup, comes with pull request 24 of the Rahat bar, once the race picks
 * its model.
 */

import type { LanguageModel, SystemModelMessage } from "ai";
import { anthropicAdapter } from "./anthropic";

export type Provider = "anthropic" | "openai";

/** The SDK's provider options (`ai` does not export the type by name). */
export type ProviderOptions = NonNullable<SystemModelMessage["providerOptions"]>;

export type Adapter = {
  provider: Provider;
  model(id: string): LanguageModel;
  /** Provider options that set the effort for a whole run. */
  effort(effort: string): ProviderOptions;
  /** Marks the end of a cached part of the prompt; none where the vendor caches by itself. */
  cacheMark: ProviderOptions | undefined;
};

export function adapterFor(provider: Provider): Adapter {
  if (provider === "anthropic") return anthropicAdapter;
  throw new Error(`no adapter for ${provider} yet`);
}
