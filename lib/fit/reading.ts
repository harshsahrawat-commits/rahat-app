/**
 * Rahat's reading of a Fit my school request (docs/fit-my-school.md; decision
 * cards D-0010 to D-0012): the admin's words read at once by the Rahat bar's
 * own agent, under her own sign-in, as work Rahat does ahead of her
 * (lib/agent/socket.ts, `ahead`), so it is the same agent and the same model
 * as the bar's, and its chat is kept among her chats like any run Rahat
 * prepares. It may read whatever she may read and propose School set-up's
 * changes as cards, and nothing else: it carries out nothing, opens no page,
 * and no skill is named in it. A change waits for her Approve on its card
 * (D-0012).
 *
 * What the reading finds is one of three things, which the database keeps
 * (fit_request_read(), migration 20261223010000):
 *   - cards that carry the request out, with Rahat's words on how it
 *     understood her (which person, what exactly, from when, for how long):
 *     the request is Ready;
 *   - one of the three rules that protect people at every school, which the
 *     model names through the `fit_not_possible` tool: Not possible at once,
 *     with the rule's own line on what is allowed instead;
 *   - neither: the request stays Sent, for the Rahat team (D-0011).
 * A reading that does not finish keeps nothing: the cards it proposed are let
 * go, and a request the team asked Rahat to prepare goes back to the team
 * (fit_reading_failed()).
 */

import { z } from "zod";
import { keyFrom } from "@/lib/agent/due";
import { ask, type Asker, type SocketDeps, type SocketEvent } from "@/lib/agent/socket";
import type { AnyRahatTool } from "@/lib/agent/tools";
import { FIT_RULES, type FitRule } from "./words";

/** The tool the reading names a protective rule with. */
export const FIT_RULE_TOOL = "fit_not_possible";

/** The most cards one reading keeps on a request (the database's limit). */
export const MAX_READING_CARDS = 5;

/**
 * The tool the model calls when a request goes against one of the protective
 * rules. It changes nothing and proposes nothing: it only tells the reading
 * which rule, so the page shows that rule's own line rather than the model's.
 */
export function fitRuleTool(found: (rule: FitRule) => void): AnyRahatTool {
  return {
    name: FIT_RULE_TOOL,
    does: "read",
    description:
      "Say that the admin's request goes against one of the three rules that protect people at every school, and which one: unpublished_marks (marks stay with their teacher until the teacher publishes them), child_details (only a child's family changes the child's details, and only the family and the medical room record health), private_items (diaries, one-to-one messages, chats with Rahat and Workspace documents nobody shared stay private). Call it only when the request cannot be done in any form at any school; then propose nothing.",
    input: z.object({ rule: z.enum(FIT_RULES) }),
    async run(input: { rule: FitRule }) {
      found(input.rule);
      return { output: { kept: true, rule: input.rule }, line: `Not possible: ${input.rule}` };
    },
  };
}

/** What the reading may use: every read the admin has, School set-up's changes, and the rule tool. */
export function fitTools(tools: readonly AnyRahatTool[], setUp: ReadonlySet<string>, found: (rule: FitRule) => void): AnyRahatTool[] {
  return [...tools.filter((t) => t.does === "read" || (t.does === "draft" && setUp.has(t.name))), fitRuleTool(found)];
}

/** What Rahat is told it is doing, after the admin's request (socket.ts reads it beside the briefing). */
export function fitNote(teamWords: string | null): string {
  const lines = [
    "This is Fit my school: the school's admin is asking Rahat, in her own words, to change how Rahat works for her school. She reads your answer beside her request on the Fit my school page. Do not ask her anything back, and never carry anything out yourself.",
    `1. If School set-up's changes can do exactly what she asked, look up what you need (the person, the Class or Section, the dates) and propose it as a card, or a few cards (${MAX_READING_CARDS} at most), that do her request and nothing more. Then say, in two or three short sentences, how you understood it: which person (with their post), what exactly, from when, and for how long. Nothing changes until she presses Approve.`,
    `2. If it goes against one of the three rules that protect people at every school, call ${FIT_RULE_TOOL} with that rule, propose nothing, and say in one sentence what is allowed instead. Marks stay with their teacher until published (published marks can be seen); only a child's family changes the child's details and only the family and the medical room record health (someone can be put in the Medical department, or see health notes without changing them); diaries, one-to-one messages, chats with Rahat and unshared Workspace documents stay private (nothing instead).`,
    "3. Otherwise, propose nothing and say in one sentence that it goes to the Rahat team, who answer by the next morning: when School set-up cannot do it yet, when it would change more than she asked, when you are not sure which person she means (two people share a name), or when it is a school's own choice that School set-up does not hold, such as who takes a Section's attendance register.",
  ];
  if (teamWords) lines.push(`The Rahat team looked at this request and asked you to prepare it, saying: "${teamWords}". Propose the change as cards for her Approve.`);
  return lines.join("\n\n");
}

/** The chat a reading starts, among her chats. */
export function readingTitle(words: string): string {
  return `Fit my school: ${words}`;
}

/** The request key of a reading: one run for a request as it stands, so a second press or a retried call starts none. */
export function readingKey(requestId: string, updatedAt: string): string {
  return keyFrom(`rahat-fit-reading:${requestId}:${new Date(updatedAt).toISOString()}`);
}

/** What one reading found, for fit_request_read(). */
export type Reading = { runId: string; cards: string[]; rule: FitRule | null; words: string };

/**
 * A reading that did not finish, with the run it started, if one started. The
 * cards that run proposed were saved as Rahat proposed them, so they are let
 * go through fit_reading_failed() (app/actions/fit.ts), and none waits for her
 * Approve outside a request.
 */
export type Unfinished = { unfinished: true; runId: string | null };

export type ReadingWho = { asker: Asker; deps: SocketDeps; tools: AnyRahatTool[]; setUp: ReadonlySet<string> };

export async function runReading(
  who: ReadingWho,
  request: { id: string; words: string; updatedAt: string; teamWords: string | null },
  run: (input: Parameters<typeof ask>[0], deps: SocketDeps) => AsyncGenerator<SocketEvent> = ask,
): Promise<Reading | Unfinished> {
  // The first rule the model names; read after the run, so held in an object the tool writes to.
  const found: { rule: FitRule | null } = { rule: null };
  const tools = fitTools(who.tools, who.setUp, (r) => {
    found.rule ??= r;
  });
  // No skill is named in a reading: the admin's words are a request, never "use my skill".
  const deps: SocketDeps = { ...who.deps, skills: undefined, pages: undefined, setAtOnce: undefined, screen: undefined };
  let runId: string | null = null;
  let text = "";
  const cards: string[] = [];
  let done = false;
  try {
    for await (const event of run(
      {
        asker: who.asker,
        words: request.words,
        chatId: null,
        place: null,
        requestKey: readingKey(request.id, request.updatedAt),
        tools,
        ahead: { title: readingTitle(request.words), note: fitNote(request.teamWords), startedBy: "on_arrival" },
      },
      deps,
    )) {
      if (event.type === "start") runId = event.runId;
      else if (event.type === "text") text += event.text;
      else if (event.type === "card" && event.card.state === "waiting" && !cards.includes(event.card.id)) cards.push(event.card.id);
      else if (event.type === "end") done = event.outcome === "done" && event.notice === null;
    }
  } catch (error) {
    // The run's own record says how it ended; what matters here is that it kept nothing.
    console.error("[fit] the reading failed:", error instanceof Error ? error.message : "error", readingKey(request.id, request.updatedAt));
    return { unfinished: true, runId };
  }
  if (!runId || !done) return { unfinished: true, runId };
  // A rule settles it: no card goes with a request that cannot be done.
  return { runId, cards: found.rule ? [] : cards.slice(0, MAX_READING_CARDS), rule: found.rule, words: text.trim() };
}
