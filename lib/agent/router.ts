/**
 * The router (docs/rahat-bar.md, decision 14; the plan's brief,
 * `step-5/rahat-bar-plan.md`, section 3): JEV reads the question and code
 * picks the model and the effort from one table. The Rahat bar itself no
 * longer asks it: since the owner's pick of 6 November 2026, after the race
 * of 7 November (IST), every question of the bar's goes straight to Sonnet
 * 5.5 at medium (`fixedPick`; "Send every question straight to Sonnet 5.5").
 * The race found the table 24% cheaper than Sonnet alone, short of the third
 * it had to save to keep its place, and slower to the first words by the
 * JEV call. The code stays, switched off, for the race's contestants
 * (race-run.ts) and for a later race.
 *
 * - A new chat takes the model and the starting effort of its first
 *   question's kind, and keeps that model for the whole chat (the owner's
 *   answer 5: Rahat never switches models in the middle of a task).
 * - A later question keeps the chat's model and takes only its kind's
 *   effort. When the chat began on Haiku and the question needs Sonnet, the
 *   chat moves up to Sonnet for the rest of its questions (`laterPick`; the
 *   owner, 6 November 2026, #620).
 * - When JEV does not answer, a new chat starts on Sonnet 5.5 at medium, and
 *   a later question goes on at medium on the chat's model.
 *
 * JEV is asked two things in one request, about the same words, read and
 * charged once (lib/jev/system-one.ts, `jevAsker`): which kind of question it
 * is (a Choice), and whether it asks Rahat to draft something or change a
 * record (a Noul). The second is a question of its own because a message can
 * be both ("who in 3-A was absent more than twice? Draft notes to their
 * parents"), and a Choice would split its probability between the two
 * (TypeSafe's guidance: "use a Noul per statement when more than one can be
 * true"). The rule that decides is in code, below: anything that may draft
 * or change, at 0.3 or above, goes to Sonnet, so every job reaches Sonnet,
 * which is the plan's gate for the router.
 */

import { RAHAT_BAR_EFFORT, RAHAT_BAR_LIGHT_MODEL, RAHAT_BAR_MODEL } from "@/lib/ai-models";
import { JevError, type Asked, type Asker, type Reply } from "@/lib/jev/system-one";

/** The kinds the router reads, as `rahat_runs.kind` keeps them. */
export const ROUTE_KINDS = ["go", "fact", "count", "job", "long"] as const;
export type RouteKind = (typeof ROUTE_KINDS)[number];

export type ModelPick = { model: string; effort: string };

/**
 * The plan's table. Going to a page needs no model once Rahat matches pages
 * itself (pull request 4); until then, and when nothing matches, it is
 * answered as one fact.
 */
export const ROUTE_TABLE: Record<RouteKind, ModelPick> = {
  go: { model: RAHAT_BAR_LIGHT_MODEL, effort: "low" },
  fact: { model: RAHAT_BAR_LIGHT_MODEL, effort: "low" },
  count: { model: RAHAT_BAR_MODEL, effort: "low" },
  job: { model: RAHAT_BAR_MODEL, effort: "medium" },
  long: { model: RAHAT_BAR_MODEL, effort: "high" },
};

/** When JEV does not answer, and the bar's every question since 6 November 2026: Sonnet 5.5 at medium. */
export const ROUTE_FALLBACK: ModelPick = { model: RAHAT_BAR_MODEL, effort: RAHAT_BAR_EFFORT };

/**
 * How long Rahat waits for JEV before it falls back. The person is waiting
 * for their answer, and TypeSafe answers most requests in about 100 ms.
 */
export const ROUTER_TIMEOUT_MS = 1_500;

/** Anything that can read a question's kind: JEV, or a stand-in in a test. Null when it could not. */
export interface Router {
  read(message: string, earlier: string | null): Promise<RouteKind | null>;
}

/** The kinds the Choice offers; a job is the Noul's to say. */
type ReadKind = Exclude<RouteKind, "job">;

/**
 * The two questions, worded in one place. `message` is the newest question;
 * `earlier_message`, on a later question, is the one the person asked
 * before it, so "and for 3-B?" can be read.
 */
export const ROUTER_QUESTIONS = {
  kind: {
    type: "choice",
    instructions:
      "What does the person want from Rahat, a school's records system, in `message`? When there is an `earlier_message`, it is the question they asked just before.",
    criteria: {
      go: "To open a page of Rahat, such as 8-B's register or the notices page, and nothing more.",
      fact: "One fact about one child, one member of staff, one Section or one day, such as whether Aarav is in school today.",
      count: "A count, a list or a comparison across many children, Sections or days, such as who in 3-A was absent more than twice in October.",
      long: "A full picture that needs many records read and explained together, such as how 4-A is doing this term, subject by subject.",
    } satisfies Record<ReadKind, string>,
  },
  changes: {
    type: "noul",
    instructions:
      "Does the person in `message` ask Rahat to draft something, to change the school's records, or to keep something for them, such as a reminder, a note or a task to run later? When there is an `earlier_message`, it is the question they asked just before.",
    criteria: {
      true: "They want something written, changed or kept, such as notes to parents drafted, marks put in, a child marked absent, a notice sent, a reminder or a note put in their diary, or a task set to run every Friday.",
      false: "They only want to see, find or open something, such as a child's attendance this month or 8-B's register.",
    },
  },
} satisfies Record<string, Asked>;

/** At or above this, the question may draft or change, and goes to Sonnet (TypeSafe's starting threshold for "not a no"). */
export const CHANGES_FLOOR = 0.3;

/** The rule that decides, from JEV's two answers. */
export function kindFrom(answers: Record<string, Reply>): RouteKind {
  const kind = answers.kind;
  const changes = answers.changes;
  if (kind?.type !== "choice" || changes?.type !== "noul") throw new Error("the router's answers are missing");
  const read = kind.choice as ReadKind;
  if (changes.noul >= CHANGES_FLOOR) return read === "long" ? "long" : "job";
  return read;
}

/** What JEV reads: the question, and the one before it on a later question. */
export function routerState(message: string, earlier: string | null): Record<string, string> {
  return earlier ? { message, earlier_message: earlier } : { message };
}

/** The router on JEV; with no JEV (no key), it never answers and Rahat falls back. */
export function jevRouter(asker: Asker | null): Router {
  return {
    async read(message, earlier) {
      if (!asker) return null;
      try {
        const { answers } = await asker.ask(routerState(message, earlier), ROUTER_QUESTIONS);
        return kindFrom(answers);
      } catch (error) {
        // The log gets the kind of failure, never the person's words.
        console.error("rahat router:", error instanceof JevError ? `JEV ${error.status ?? "no answer"}` : "unreadable answer");
        return null;
      }
    },
  };
}

/** A new chat's model and starting effort, and how they were chosen. */
export function firstPick(kind: RouteKind | null): ModelPick & { routedBy: "router" | "fallback" } {
  return kind ? { ...ROUTE_TABLE[kind], routedBy: "router" } : { ...ROUTE_FALLBACK, routedBy: "fallback" };
}

/** Haiku is the lighter model; any other the bar runs is Sonnet's equal. */
function weight(model: string): number {
  return model === RAHAT_BAR_LIGHT_MODEL ? 0 : 1;
}

/**
 * A later question's model and effort. The chat keeps its model, and the
 * question takes only its effort, unless it needs a heavier model than the
 * chat began on: then the chat moves up to that model for the rest of its
 * questions, rather than turning the person away (the owner, 6 November
 * 2026, #620). A chat never moves down, so its cached start is kept.
 */
export function laterPick(chatModel: string, kind: RouteKind | null): ModelPick {
  if (!kind) return { model: chatModel, effort: ROUTE_FALLBACK.effort };
  const pick = ROUTE_TABLE[kind];
  return { model: weight(chatModel) < weight(pick.model) ? pick.model : chatModel, effort: pick.effort };
}

/**
 * The bar's model with no router (the owner, 6 November 2026, decision 14):
 * Sonnet 5.5 at medium for every question. A new chat starts on it; a chat
 * begun on Haiku before then moves up to it for its next question, as
 * `laterPick` would move it, and a chat never moves down.
 */
export function fixedPick(chatModel: string | null): ModelPick {
  if (chatModel === null) return { ...ROUTE_FALLBACK };
  return { model: weight(chatModel) < weight(ROUTE_FALLBACK.model) ? ROUTE_FALLBACK.model : chatModel, effort: ROUTE_FALLBACK.effort };
}
