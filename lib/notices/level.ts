/**
 * How urgent a notice is for the people it reaches: the one decision Rahat
 * makes about a notice, once, when it is sent, never once per parent
 * (docs/build-plan.md, decision 6a; the owner, 25 October 2026).
 *
 * THREE LEVELS, as the home page and the bell show them:
 *   - urgent: pinned on top of "Waiting for you" with the word Urgent, and
 *     always in the bell's count;
 *   - waiting: in "Waiting for you", in the bell from its start-by day, shown
 *     Due soon from then (lib/waiting/items.ts);
 *   - information: in "For your information", never in the bell's count.
 *
 * JUDGEMENTS FROM JEV, THE DECISION IN CODE (TypeSafe's skill, version
 * 0.6.2, which the owner asked to be used on 31 October 2026; the note for
 * this pull request, step-1/notices-pr7-typesafe-note.md in the project
 * files). JEV is asked four yes-or-no questions (Nouls) about the notice's
 * words in one request, and `decide` below turns the answers into the level:
 *   - does it ask the people it reaches to do something?
 *   - does it ask them to do something today or tomorrow?
 *   - does it tell of a change to the school day today or tomorrow?
 *   - is it about a child's health or safety?
 * JEV reads only the notice, who sent it and who it goes to. Dates are code's
 * (the skill: "Dates and arithmetic belong in code"): a deadline by the next
 * school day makes the notice urgent, worked out here from the day it is
 * sent. The sender's Urgent tick, deadline and "Ask for a reply" stay out of
 * what JEV reads, so they cannot sway its reading of the words (the skill:
 * "Every field in the state should be relevant"), and code weighs them below.
 *
 * THE TRUTH TABLE (`decide`). A Noul above LEVEL_YES reads as yes, one below
 * LEVEL_NO as no, and one between is unsettled.
 *   - Urgent: a deadline by the next school day, or a yes to any of the last
 *     three questions; or one of them unsettled and the sender ticked Urgent,
 *     because the sender's own view settles what the words leave open.
 *   - Otherwise it needs them (waiting): a deadline, "Ask for a reply" (a
 *     request to the family always waits for them, decision 6), or a yes to
 *     the first question.
 *   - Otherwise For information.
 * An unsettled answer that nothing of the sender's settles counts as no: the
 * notice drops to the quieter level, as far as For information (decision 6a,
 * the owner's rule of 25 October 2026: "a low-confidence answer falls back to
 * For information"), and `fellBack` records that it did. JEV's
 * `confidence` is never the gate (the skill: "Confidence is rarely the
 * gate"); the decision keeps how certain the least certain of the four
 * answers was, for the record.
 *
 * WHO DECIDES WITHOUT JEV. Until the JEV key is in place, and whenever JEV
 * cannot answer, the sender's own choices decide: the Urgent tick makes it
 * urgent, a deadline or a reply asked for makes it waiting, and anything else
 * is information (`levelFromSender`). A failure is not a judgement, so it is
 * not an unsettled answer.
 *
 * Every question's wording and both thresholds are here and nowhere else.
 * Before a change to them, the labelled banks (./level-bank.ts) are run
 * through JEV again with `npm run test:jev`. Notices are in English, Rahat's
 * one language (the owner, 29 October 2026).
 *
 * Pure apart from the asker it is handed: no Supabase, no React.
 */

import type { Asked, Asker, Reply } from "@/lib/jev/system-one";

export type NoticeLevel = "urgent" | "waiting" | "information";

export const NOTICE_LEVELS: readonly NoticeLevel[] = ["urgent", "waiting", "information"];

/** What the decision reads about a notice. */
export type NoticeForLevel = {
  /** The short line every card shows: "Science fair: bring your model by Friday". */
  title: string;
  /** The notice in full. */
  text: string;
  /** Who sends it, as recipients see it: their name ("Ritu Sharma"), as the notice keeps it. */
  sender: string;
  /** Who it goes to: "Parents of 8-B". */
  audience: string;
  /** The day it is sent, YYYY-MM-DD in India. */
  sentOn: string;
  /** The deadline, YYYY-MM-DD in India, or null. */
  dueOn: string | null;
  /** The sender ticked Urgent. */
  senderUrgent: boolean;
  /** "Ask for a reply" is on: a question to one child's family. */
  asksReply: boolean;
};

/** The four questions, by the id JEV answers them under. */
export type LevelQuestionId = "asks_action" | "act_soon" | "day_changes" | "health_or_safety";

/** JEV's answer to each question: the probability, from 0 to 1, that it is true. */
export type LevelAnswers = Record<LevelQuestionId, number>;

/** The level, who decided it, and what it rested on. */
export type LevelDecision = {
  level: NoticeLevel;
  /** "jev" when JEV answered, "sender" when the sender's own choices decided. */
  by: "jev" | "sender";
  /**
   * How certain the least certain of JEV's four answers was, from 0.5 to 1
   * (a Noul of 0.9 or of 0.1 is 0.9 certain); null when the sender's
   * choices decided. A record, never a gate.
   */
  confidence: number | null;
  /** The model version that answered; null when the sender's choices decided. */
  model: string | null;
  /** An unsettled answer made the notice quieter than it would be if that answer were yes (decision 6a). */
  fellBack: boolean;
  /** JEV's answers, for the measurement and the log; null when it was not asked. */
  answers: LevelAnswers | null;
};

/** Above this, a Noul reads as yes; below LEVEL_NO as no; between, unsettled (the skill's starting thresholds). */
export const LEVEL_YES = 0.7;
export const LEVEL_NO = 0.3;

/**
 * The questions, all about the same state. Each is one judgement a person
 * could make at a glance, with what yes and what no look like. The examples
 * are not taken from the labelled banks, so the banks still measure them.
 */
export const LEVEL_QUESTIONS: Record<LevelQuestionId, Asked & { type: "noul" }> = {
  asks_action: {
    type: "noul",
    instructions: "Does `notice` ask the people in `audience` to do something?",
    criteria: {
      true: "It asks them to bring, send, sign, pay, fill in, check, reply, collect or come to the school.",
      false: "It tells them news, a result, an event or a change, and asks nothing of them.",
    },
  },
  act_soon: {
    type: "noul",
    instructions: "Does `notice` ask the people in `audience` to do something today or tomorrow?",
    criteria: {
      true: "It asks them to act now, today or tomorrow, such as packing a raincoat for tomorrow or picking their child up from the office now.",
      false: "It asks for something by a later day, such as next week or the 20th, or it asks nothing of them.",
    },
  },
  day_changes: {
    type: "noul",
    instructions: "Does `notice` tell of a change to the school day today or tomorrow?",
    criteria: {
      true: "Today or tomorrow the school is closed or closes early, the timings change, transport does not run as usual, or a way into the school is shut.",
      false: "The change starts on a later day, such as a holiday next month, or nothing about the school day changes.",
    },
  },
  health_or_safety: {
    type: "noul",
    instructions: "Is `notice` about a child's health or safety?",
    criteria: {
      true: "A child is hurt or unwell, an illness is going round, children may have eaten something bad, or a child is not where they should be.",
      false: "A routine matter in which nobody is at risk, such as a sports day timetable or a change of uniform.",
    },
  },
};

/** The fields JEV reads, named as the questions name them: the words, who sent them and to whom. */
export function levelState(n: NoticeForLevel): Record<string, unknown> {
  return {
    notice: { title: n.title, text: n.text },
    sender: n.sender,
    audience: n.audience,
  };
}

/** The sender's own choices: the Urgent tick, then a deadline or a reply asked for. */
export function levelFromSender(n: Pick<NoticeForLevel, "senderUrgent" | "dueOn" | "asksReply">): NoticeLevel {
  if (n.senderUrgent) return "urgent";
  if (n.dueOn !== null || n.asksReply) return "waiting";
  return "information";
}

/** The day after `day` that is not a Sunday, YYYY-MM-DD: the next school day, before the calendar's holidays. */
export function nextSchoolDay(day: string): string {
  const d = new Date(`${day}T00:00:00Z`);
  do d.setUTCDate(d.getUTCDate() + 1);
  while (d.getUTCDay() === 0);
  return d.toISOString().slice(0, 10);
}

type Reading = "yes" | "no" | "unsettled";

function reading(p: number): Reading {
  if (p > LEVEL_YES) return "yes";
  if (p < LEVEL_NO) return "no";
  return "unsettled";
}

const URGENT_SIGNS: readonly LevelQuestionId[] = ["act_soon", "day_changes", "health_or_safety"];

/** The level from settled readings: `asYes` turns every unsettled answer into a yes, to see what it would have been. */
function levelFrom(n: NoticeForLevel, read: Record<LevelQuestionId, Reading>, asYes: boolean): NoticeLevel {
  const yes = (id: LevelQuestionId) => read[id] === "yes" || (asYes && read[id] === "unsettled");
  const dueSoon = n.dueOn !== null && n.dueOn <= nextSchoolDay(n.sentOn);
  const tickSettles = n.senderUrgent && URGENT_SIGNS.some((id) => read[id] === "unsettled");
  if (dueSoon || URGENT_SIGNS.some(yes) || tickSettles) return "urgent";
  if (n.dueOn !== null || n.asksReply || yes("asks_action")) return "waiting";
  return "information";
}

const RANK: Record<NoticeLevel, number> = { information: 0, waiting: 1, urgent: 2 };

/** The truth table: JEV's four answers and the notice's own facts, to a level. Pure. */
export function decide(n: NoticeForLevel, answers: LevelAnswers): { level: NoticeLevel; fellBack: boolean; confidence: number } {
  const read = Object.fromEntries((Object.keys(LEVEL_QUESTIONS) as LevelQuestionId[]).map((id) => [id, reading(answers[id])])) as Record<
    LevelQuestionId,
    Reading
  >;
  const level = levelFrom(n, read, false);
  const fellBack = RANK[levelFrom(n, read, true)] > RANK[level];
  const confidence = Math.min(...(Object.keys(LEVEL_QUESTIONS) as LevelQuestionId[]).map((id) => Math.max(answers[id], 1 - answers[id])));
  return { level, fellBack, confidence };
}

/** JEV's answers out of its reply, or null when one is missing or of the wrong type. */
export function levelAnswers(replies: Record<string, Reply>): LevelAnswers | null {
  const answers: Partial<LevelAnswers> = {};
  for (const id of Object.keys(LEVEL_QUESTIONS) as LevelQuestionId[]) {
    const reply = replies[id];
    if (!reply || reply.type !== "noul") return null;
    answers[id] = reply.noul;
  }
  return answers as LevelAnswers;
}

/**
 * The notice's level. `asker` is JEV (lib/jev/system-one.ts, jevAsker), or
 * null while there is no key; a test hands in a stand-in.
 */
export async function decideLevel(n: NoticeForLevel, asker: Asker | null): Promise<LevelDecision> {
  const bySender: LevelDecision = { level: levelFromSender(n), by: "sender", confidence: null, model: null, fellBack: false, answers: null };
  if (!asker) return bySender;
  let result;
  try {
    result = await asker.ask(levelState(n), LEVEL_QUESTIONS);
  } catch (err) {
    console.error("[notice-level] JEV could not answer; the sender's choices decide:", err instanceof Error ? err.message : err);
    return bySender;
  }
  const answers = levelAnswers(result.answers);
  if (!answers) {
    console.error("[notice-level] JEV's answer lacked a question; the sender's choices decide");
    return bySender;
  }
  const { level, fellBack, confidence } = decide(n, answers);
  return { level, by: "jev", confidence, model: result.model, fellBack, answers };
}
