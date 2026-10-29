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
 * WHO DECIDES. JEV, from the notice's words, its sender, the day it is sent,
 * its deadline and the sender's own Urgent tick; an answer below the
 * confidence floor falls back to information (decision 6a). Until the JEV key
 * is in place, and whenever JEV cannot answer, the sender's own choices
 * decide: the Urgent tick makes it urgent, a deadline or a reply asked for
 * makes it waiting, and anything else is information. A failure is not a
 * judgement, so it does not count as JEV's low-confidence answer.
 *
 * ONE RULE STAYS IN CODE whoever decides: a notice that asks for a reply is a
 * request to the family (decision 6), so it always waits for them and is
 * never only information.
 *
 * Before JEV is switched on, the labelled bank (./level-bank.ts) is run
 * through it in English and Hindi with `npm run test:jev`, and the owner sees
 * how often it agrees and how often it falls back (decision 6a).
 *
 * Pure apart from the judge it is handed: no Supabase, no React.
 */

import type { ChoiceQuestion, Judge } from "@/lib/jev/system-one";

export type NoticeLevel = "urgent" | "waiting" | "information";

export const NOTICE_LEVELS: readonly NoticeLevel[] = ["urgent", "waiting", "information"];

/** What the decision reads about a notice. */
export type NoticeForLevel = {
  /** The short line every card shows: "Science fair: bring your model by Friday". */
  title: string;
  /** The notice in full, in whatever language the sender wrote it. */
  text: string;
  /** Who sends it, as recipients see it: "Ritu Sharma, Class teacher of 8-B". */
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

/** The level, who decided it, and how sure JEV was when it did. */
export type LevelDecision = {
  level: NoticeLevel;
  /** "jev" when JEV answered, "sender" when the sender's own choices decided. */
  by: "jev" | "sender";
  /** JEV's confidence, 0 to 1; null when the sender's choices decided. */
  confidence: number | null;
  /** The model version that answered; null when the sender's choices decided. */
  model: string | null;
  /** JEV answered below the floor, so the notice went to information (decision 6a). */
  fellBack: boolean;
};

/**
 * Below this confidence JEV's answer is not used and the notice goes to
 * information. TypeSafe's suggested starting point; set from the labelled
 * bank, in English and in Hindi, before JEV is switched on, because a floor
 * tuned on one language or model version does not carry to another.
 */
export const JEV_MIN_CONFIDENCE = 0.6;

/** The question JEV is asked, the same for every notice. */
export const LEVEL_QUESTION: ChoiceQuestion<NoticeLevel> = {
  instructions:
    "A school sends this `notice` to `audience`. How should it reach each person in `audience`? Read the notice in whatever language it is written. `sender_marked_urgent` is the sender's own view and may be wrong.",
  criteria: {
    urgent:
      "Urgent: they must know it or act on it today or tomorrow. For example a closure or a change to the next school day, a safety or health matter, or something about their child that cannot wait.",
    waiting:
      "Needs them, not urgently: it asks them to do something, such as bring, sign, pay, submit, reply or come to the school, by a date or soon.",
    information:
      "For information: news, a result or an event to know about, or a reminder of something already known, that asks nothing of them now.",
  },
};

/** The fields JEV reads, named as the question names them. */
export function levelState(n: NoticeForLevel): Record<string, unknown> {
  return {
    notice: { title: n.title, text: n.text },
    sender: n.sender,
    audience: n.audience,
    sent_on: n.sentOn,
    deadline: n.dueOn,
    sender_marked_urgent: n.senderUrgent,
    asks_for_a_reply: n.asksReply,
  };
}

/** The sender's own choices: the Urgent tick, then a deadline or a reply asked for. */
export function levelFromSender(n: Pick<NoticeForLevel, "senderUrgent" | "dueOn" | "asksReply">): NoticeLevel {
  if (n.senderUrgent) return "urgent";
  if (n.dueOn !== null || n.asksReply) return "waiting";
  return "information";
}

/** A notice that asks for a reply always waits for the family. */
function withReplyRule(level: NoticeLevel, n: Pick<NoticeForLevel, "asksReply">): NoticeLevel {
  return n.asksReply && level === "information" ? "waiting" : level;
}

/**
 * The notice's level. `judge` is JEV (lib/jev/system-one.ts, jevJudge), or
 * null while there is no key; a test hands in a stand-in.
 */
export async function decideLevel(n: NoticeForLevel, judge: Judge | null): Promise<LevelDecision> {
  const bySender: LevelDecision = { level: levelFromSender(n), by: "sender", confidence: null, model: null, fellBack: false };
  if (!judge) return bySender;
  let answer;
  try {
    answer = await judge.choose(levelState(n), LEVEL_QUESTION);
  } catch (err) {
    console.error("[notice-level] JEV could not answer; the sender's choices decide:", err);
    return bySender;
  }
  const fellBack = answer.confidence < JEV_MIN_CONFIDENCE;
  return {
    level: withReplyRule(fellBack ? "information" : answer.choice, n),
    by: "jev",
    confidence: answer.confidence,
    model: answer.model,
    fellBack,
  };
}
