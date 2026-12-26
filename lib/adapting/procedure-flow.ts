/**
 * A school's procedure as a flow diagram (docs/adapting-plan.md, section 5.5;
 * Harsh's answer of 28 November 2026: in the document the school reads, each
 * procedure is drawn as a flow diagram, with its steps in words beside it).
 *
 * What the drawing says, in plain code: one box a step, in order, and a step
 * written "If the bus is more than 15 minutes late: ring each parent" as a
 * question, whose Yes leads to what to do and whose No goes on to the next
 * step. The plan's page (app/team/[school]/plan/ProcedureFlow.tsx) and the
 * PDF (./plan-print.ts) both draw exactly this, so the two never differ.
 *
 * Pure: no React, no HTML.
 */

/** One step as the diagram draws it, numbered as the steps beside it are. */
export type FlowStep = {
  n: number;
  /** For a step that starts with "If": the question it asks. */
  asks: string | null;
  /** What to do; after a question, what to do on Yes. */
  does: string;
};

/** The words around the steps, for both drawings. */
export const FLOW_COPY = {
  yes: "Yes",
  no: "No",
  end: "Done",
  drawn: (name: string) => `${name} as a flow diagram; its steps are written beside it.`,
} as const;

/** The most of a step a box shows; the rest is in the steps beside it. */
export const FLOW_WORDS_MAX = 90;

/** Words for a box: a capital first, no full stop, cut at a word when long. */
function boxWords(text: string, max = FLOW_WORDS_MAX): string {
  const words = text.trim().replace(/[.;]+$/, "");
  const all = Array.from(words.charAt(0).toUpperCase() + words.slice(1));
  if (all.length <= max) return all.join("");
  const room = all.slice(0, max);
  const at = room.lastIndexOf(" ");
  return `${(at > 0 ? room.slice(0, at) : room.slice(0, max - 1)).join("").replace(/[,;:]$/, "")}…`;
}

/** A question that only points back to the step before it ("If not: …"). */
const POINTS_BACK = /^(?:not|so|yes|no|none)$/iu;
/** Words that tell somebody to say something, so what follows the colon is what they say ("If a parent rings say: …"). */
const SAYS = /\b(?:say|tell|write|announce)\b|(?:\b(?:says|said|writes|reads|is|are)|(?<!\b(?:a|an|any|no|the)\s)\b(?:ask|reply|text|message)(?:\s+(?:them|him|her))?)$/iu;
/** Words that make what to do more than one thing to do on Yes ("…, otherwise send them to Accounts"). */
const MORE_THAN_YES = /\b(?:otherwise|else|unless|if)\b|:\s/iu;

/**
 * The question of an "If" step and what to do on Yes, split at the colon the
 * team's form asks for ("If the bus comes after 8:30: note it"). A comma never
 * says where a question ends: it can as well stand inside a list ("If the
 * driver, marshal or a parent rings tell …") or in what to do. A step that
 * says more than one question and what to do on Yes is not split either: it
 * stays one box, in the school's words. No rule here can read every sentence,
 * so the team looks at the drawing before the heads do.
 */
function question(step: string): { asks: string; does: string } | null {
  const said = /^if\s+(.+)$/iu.exec(step.trim())?.[1];
  const colon = said === undefined ? null : /:\s/u.exec(said);
  if (!said || !colon) return null;
  const asks = said.slice(0, colon.index).trim().replace(/\?+$/, "");
  const does = said.slice(colon.index + 1).trim().replace(/^then\s+/i, "");
  if (!asks || !does || /,\s/u.test(asks) || POINTS_BACK.test(asks) || SAYS.test(asks) || MORE_THAN_YES.test(does)) return null;
  return { asks, does };
}

/** The steps as the diagram draws them. */
export function flowOf(steps: readonly string[]): FlowStep[] {
  return steps.map((step, i) => {
    const q = question(step);
    return { n: i + 1, asks: q ? `${boxWords(q.asks, FLOW_WORDS_MAX - 1)}?` : null, does: boxWords(q ? q.does : step) };
  });
}
