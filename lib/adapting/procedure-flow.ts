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

/**
 * The question of an "If" step and what to do on Yes: up to a colon before a
 * space ("If the bus comes after 8:30: note it"), or else up to the step's
 * only comma before a space (the one in "Rs 10,000" is part of the number).
 * A step whose comma leaves that in doubt is not split, so a question is
 * never cut short or drawn wrong: one before the colon ("If a parent rings,
 * say: the bus is late"), or one that only joins two parts of the question
 * ("If the bus is late, or the driver has not rung …").
 */
function question(step: string): { asks: string; does: string } | null {
  const said = /^if\s+(.+)$/iu.exec(step.trim())?.[1];
  if (!said) return null;
  const colon = /:\s/u.exec(said)?.index ?? null;
  const commas = [...said.matchAll(/,\s+/gu)];
  const only = commas.length === 1 && !/^(?:or|and|but|nor)\b/iu.test(said.slice(commas[0]!.index + commas[0]![0].length)) ? commas[0]!.index : -1;
  const at = colon === null ? only : commas.some((c) => c.index < colon) ? -1 : colon;
  if (at <= 0) return null;
  const asks = said.slice(0, at).trim().replace(/\?+$/, "");
  const does = said.slice(at + 1).trim().replace(/^then\s+/i, "");
  return asks && does ? { asks, does } : null;
}

/** The steps as the diagram draws them. */
export function flowOf(steps: readonly string[]): FlowStep[] {
  return steps.map((step, i) => {
    const q = question(step);
    return { n: i + 1, asks: q ? `${boxWords(q.asks, FLOW_WORDS_MAX - 1)}?` : null, does: boxWords(q ? q.does : step) };
  });
}
