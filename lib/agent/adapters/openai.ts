/**
 * OpenAI's adapter, the Rahat bar's backup for when Claude cannot answer
 * (docs/rahat-bar.md, section 3; the owner's backbone decision of 16 October
 * 2026: "the models are rented directly from Anthropic and OpenAI"). On
 * @ai-sdk/openai, pinned in package.json beside @ai-sdk/anthropic and on the
 * same @ai-sdk/provider-utils, and on OpenAI's Responses API, which GPT-6.1
 * Terra and Sol need for tool calling (their model pages, read through
 * Context7 on 5 November 2026). The provider reads OPENAI_API_KEY by itself.
 *
 * What it sends, from the installed provider's own code and option notes
 * (4.0.108) and OpenAI's guides (reasoning, prompt caching), read on
 * 5 November 2026:
 *
 * - **The effort per question keeps the cache.** GPT-6 models take a
 *   `configuration_update` item that sets the reasoning effort from that
 *   point on "while preserving the earlier cached prefix" (the prompt
 *   caching guide). The provider sends one for an effort-only system message
 *   with empty content and `providerOptions.openai.reasoningEffortUpdate`,
 *   the same shape as Anthropic's note, so the socket's effort note works
 *   unchanged and the run's own effort is never set. Terra takes none, low,
 *   medium, high, xhigh and max, and Sol the same without none; the router
 *   uses low, medium and high.
 * - **The cache mark.** A `prompt_cache_breakpoint` on the cached opening
 *   (Rahat's rules and the school), so the staff of one school share it, as
 *   on Claude. OpenAI also places one by itself at the end of the latest
 *   message, which covers the chat so far. Its reads cost a twentieth of the
 *   input price and its 30-minute writes 1.25 times it (CACHE_PRICES).
 * - **Nothing kept at OpenAI** (`store: false`), as nothing durable stays
 *   with any vendor (socket.ts): the chat is replayed from Rahat's own
 *   records each question. With it the provider asks for the model's
 *   reasoning in encrypted form, so the steps of one question carry it from
 *   one call to the next.
 * - **Tool inputs are checked by Rahat, not by OpenAI's strict mode**
 *   (`strictJsonSchema: false`). Strict mode refuses a whole request whose
 *   tool schemas use anything it does not support, and a backup that refuses
 *   every question is no backup. The AI SDK still checks every tool call
 *   against the tool's own schema before Rahat runs it, and a call that does
 *   not fit goes back to the model as an error.
 */

import { openai } from "@ai-sdk/openai";
import { defaultSettingsMiddleware, wrapLanguageModel, type LanguageModel } from "ai";
import type { Adapter, ProviderOptions } from "./index";

/** The efforts both backup models take (Sol has no "none"), and the same words as Anthropic's. */
const EFFORTS = ["low", "medium", "high", "xhigh", "max"] as const;
type Effort = (typeof EFFORTS)[number];

function isEffort(value: string): value is Effort {
  return (EFFORTS as readonly string[]).includes(value);
}

/** Sent with every OpenAI run, whatever its effort: see the header. */
export const OPENAI_RUN_OPTIONS = { openai: { store: false, strictJsonSchema: false } } satisfies ProviderOptions;

type ResponsesModel = ReturnType<typeof openai.responses>;

/** A model on the Responses API, with OPENAI_RUN_OPTIONS under every call; a test hands in its own provider. */
export function openaiModel(id: string, provider: (id: string) => ResponsesModel = (m) => openai.responses(m)): LanguageModel {
  return wrapLanguageModel({ model: provider(id), middleware: defaultSettingsMiddleware({ settings: { providerOptions: OPENAI_RUN_OPTIONS } }) });
}

export const openaiAdapter: Adapter = {
  provider: "openai",
  model: (id) => openaiModel(id),
  effort(effort) {
    if (!isEffort(effort)) throw new Error(`not an OpenAI effort: ${effort}`);
    return { openai: { reasoningEffort: effort } };
  },
  effortNote(effort) {
    if (!isEffort(effort)) throw new Error(`not an OpenAI effort: ${effort}`);
    return { role: "system", content: "", providerOptions: { openai: { reasoningEffortUpdate: effort } } };
  },
  cacheMark: { openai: { promptCacheBreakpoint: { mode: "explicit" } } },
};
