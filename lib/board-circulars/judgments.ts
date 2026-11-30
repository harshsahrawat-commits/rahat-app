/**
 * What a board circular asks of a school, decided in code from JEV's answers
 * (docs/board-circulars.md, "The reader"; the candidate the owner liked on
 * 1 November 2026, "save it so we come back to it"): judgments from JEV,
 * decisions in code, as TypeSafe's skill advises.
 *
 * - Whether schools must act is a Choice of three situations, paired with a
 *   Noul, "Does it ask schools to do anything?": a Choice always picks one,
 *   so code reads it only when that Noul is above ASKS_LINE.
 * - The date to act by is never JEV's: it is read in code from the words the
 *   circular itself uses (./dates.ts), and without one a "by a date" answer
 *   becomes "act, no date given".
 * - The Classes are one Noul per stage, since a circular often touches
 *   several at once, plus "Does it apply to every Class?".
 * - "About assessment or report cards" is one Noul.
 *
 * The lines are first guesses, to be set from the bank of past circulars
 * (lib/board-circulars/bank.ts) before the reader is switched on.
 *
 * Pure: no network.
 */

import type { Asked, AskResult } from "@/lib/jev/system-one";

export const STAGES = ["foundational", "preparatory", "middle", "secondary", "senior_secondary"] as const;
export type Stage = (typeof STAGES)[number];
export type Action = "by_date" | "no_date" | "info";

/** Above this, the circular asks schools to do something. */
export const ASKS_LINE = 0.7;
/** Above this, a stage, every Class or assessment counts as yes. */
export const YES_LINE = 0.5;

const STAGE_WORDS: Record<Stage, string> = {
  foundational: "the Foundational stage (Balvatika, Classes 1 and 2)",
  preparatory: "the Preparatory stage (Classes 3 to 5)",
  middle: "the Middle stage (Classes 6 to 8)",
  secondary: "the Secondary stage (Classes 9 and 10)",
  senior_secondary: "the Senior Secondary stage (Classes 11 and 12)",
};

/** The questions, asked together about one circular in one request. */
export const QUESTIONS: Record<string, Asked> = {
  asks: {
    type: "noul",
    instructions: "Does `circular` ask schools, their principals or their staff to do anything (submit, upload, register, conduct, send, change something)?",
  },
  action: {
    type: "choice",
    instructions: "Which describes what `circular` asks of schools?",
    criteria: {
      by_date: "Schools must do something by a last date or deadline that the circular gives.",
      no_date: "Schools must do something, but the circular gives no last date for it.",
      info: "Schools are only being told something; nothing is asked of them.",
    },
  },
  ...Object.fromEntries(
    STAGES.map((stage) => [
      `stage_${stage}`,
      { type: "noul", instructions: `Does \`circular\` concern students, teachers or classes in ${STAGE_WORDS[stage]}?` } satisfies Asked,
    ]),
  ),
  every_class: { type: "noul", instructions: "Does `circular` apply to every Class of a school alike, rather than to particular Classes?" },
  assessment: {
    type: "noul",
    instructions: "Is `circular` about assessment, examinations, marks, grading or report cards?",
  },
};

export type Judged = {
  action: Action;
  actBy: string | null;
  stages: Stage[];
  everyClass: boolean;
  aboutAssessment: boolean;
  /** JEV's own answers, kept with the reading. */
  answers: Record<string, unknown>;
};

const noul = (r: AskResult, id: string): number => {
  const a = r.answers[id];
  return a && a.type === "noul" ? a.noul : 0;
};

/** The decisions, from JEV's answers and the date code read from the circular's words. */
export function decide(result: AskResult, actBy: string | null): Judged {
  const asks = noul(result, "asks") > ASKS_LINE;
  const choice = result.answers.action;
  const picked = choice && choice.type === "choice" ? (choice.choice as Action) : "info";
  let action: Action = asks ? (picked === "info" ? "no_date" : picked) : "info";
  if (action === "by_date" && actBy === null) action = "no_date";
  // A date the circular gives but JEV did not read as a deadline stays out.
  const date = action === "by_date" ? actBy : null;
  const everyClass = noul(result, "every_class") > YES_LINE;
  const stages = everyClass ? [] : STAGES.filter((s) => noul(result, `stage_${s}`) > YES_LINE);
  return {
    action,
    actBy: date,
    stages,
    everyClass,
    aboutAssessment: noul(result, "assessment") > YES_LINE,
    answers: { model: result.model, ...result.answers },
  };
}

/** Without JEV (no key): only what code can tell, a date the circular gives as its last date. */
export function decideWithoutJudge(actBy: string | null): Judged {
  return { action: actBy ? "by_date" : "info", actBy, stages: [], everyClass: false, aboutAssessment: false, answers: {} };
}

/** The Classes in words for the item: "Classes 9 to 12", "Every Class", or null when none is known. */
export function classesInWords(stages: readonly string[], everyClass: boolean): string | null {
  if (everyClass) return "Every Class";
  const ranges: Record<Stage, [string, string]> = {
    foundational: ["Balvatika", "2"],
    preparatory: ["3", "5"],
    middle: ["6", "8"],
    secondary: ["9", "10"],
    senior_secondary: ["11", "12"],
  };
  const held = STAGES.filter((s) => stages.includes(s));
  if (held.length === 0) return null;
  // Neighbouring stages join into one range: Secondary and Senior Secondary are Classes 9 to 12.
  const parts: string[] = [];
  let i = 0;
  while (i < held.length) {
    let j = i;
    while (j + 1 < held.length && STAGES.indexOf(held[j + 1]!) === STAGES.indexOf(held[j]!) + 1) j += 1;
    const from = ranges[held[i]!][0];
    const to = ranges[held[j]!][1];
    parts.push(from === "Balvatika" ? `Balvatika to Class ${to}` : `${from} to ${to}`);
    i = j + 1;
  }
  const words = parts.map((p) => (p.startsWith("Balvatika") ? p : `Classes ${p}`));
  return words.join(" and ");
}
