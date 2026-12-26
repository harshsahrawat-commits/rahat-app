/**
 * What the Rahat team's list of Fit my school requests shows on the team's
 * home, beside Feedback and ideas (docs/fit-my-school.md; the plan, section
 * 5), worked out from what team_fit_requests() answers (migration
 * 20261223010000). Each school's admin asked Rahat for a change in their own
 * words; Rahat read it at once, and what it could not make waits here for
 * the team's answer by 8 AM India time. Pure, so it is tested without
 * rendering the page. The team's own screen, so it names the school and the
 * admin; nothing here is shown to anyone at a school.
 */

import { answerDueBy, dueWords, isFitRule, sentDay, teamMayAnswer, TEAM_ANSWERS, type TeamAnswer } from "@/lib/fit/rules";
import { FIT_STATES, FIT_WORDS, type FitRule, type FitState } from "@/lib/fit/words";

export const FIT_TEAM_COPY = {
  heading: "Fit my school requests",
  lead:
    "What each school's admin asked Rahat to change, in their own words, with Rahat's reading of it. Answer the ones with the team by 8 AM India time. No answer here changes a setting: Ready asks Rahat to read the request again under the admin's own sign-in, and the admin approves the change.",
  none: "No request yet.",
  waiting: (n: number) => (n === 0 ? "Nothing waits for the team." : n === 1 ? "1 request waits for the team." : `${n} requests wait for the team.`),
  openTitle: "With the team",
  restTitle: "Answered",
  restNone: "None answered yet.",
  /** "Anita Admin Test, Dev School" */
  from: (asker: string, school: string) => `${asker}, ${school}`,
  sentOn: (day: string) => `Sent on ${day}`,
  dueBy: (when: string) => `Answer by ${when}`,
  late: (when: string) => `Late: the answer was due by ${when}`,
  /** Where a request stands, as the team reads it. */
  states: {
    sent: "With the team",
    to_prepare: "Rahat prepares it on the admin's next visit",
    question: "Waiting for the admin's answer",
    ready: "Waiting for the admin's Approve",
    done: "Done",
    not_now: "Not now",
    planned: "Planned",
    not_possible: "Not possible",
    withdrawn: "Withdrawn",
  } satisfies Record<FitState, string>,
  reading: "Rahat's reading",
  noReading: "Rahat has not read it yet, or its reading failed.",
  rule: "Against a rule that protects people:",
  cards: "Rahat's cards:",
  cardStatus: {
    waiting: "waiting",
    approved: "approved",
    declined: "declined",
    expired: "expired",
    cancelled: "let go",
  } as Record<string, string>,
  cardFailed: "failed",
  said: "Said so far",
  teamSaid: "The Rahat team",
  schoolSaid: "The admin",
  /** The team's four answers, in the plan's words (section 5; R2). */
  answers: {
    question: "Question",
    planned: "Planned",
    not_possible: "Not possible",
    prepare: "Ready",
  } satisfies Record<TeamAnswer, string>,
  /** The admin's own answer to the team's question, in the list of what was said. */
  herAnswer: "Answer",
  hints: {
    question: "Ask the admin one thing back. The admin answers on Fit my school, and the request comes back to the team.",
    planned: "It will be built, for this school or for every school. Say what, in one line. Once it is built, answer Ready.",
    not_possible: "Say why, and what is allowed instead.",
    prepare: "Say what Rahat should prepare. Rahat reads the request again with these words the next time the admin opens Fit my school, and the admin approves the change.",
  } satisfies Record<TeamAnswer, string>,
  form: {
    legend: "Answer",
    label: "Message",
    send: "Send",
    sending: "Sending…",
    sent: "Sent. The admin sees it on Fit my school.",
  },
  refusals: {
    signIn: "Sign in again to answer.",
    notFound: "This page doesn't exist.",
    gone: "Rahat has no such request.",
    kind: "Choose an answer.",
    notOpen: "This request has moved on. Reload the page to see where it stands.",
    empty: "Write the message first.",
    tooLong: "That is longer than 2,000 characters.",
    tryAgain: "Couldn't send it just now. Try again.",
  },
  tableLabel: "Fit my school requests",
} as const;

/** One request, as team_fit_requests() answers it. */
export type TeamFitRow = {
  id: string;
  school_id: string;
  school_name: string;
  school_slug: string;
  asker_name: string;
  words: string;
  sent_at: string;
  state: string;
  updated_at: string;
  readings: number;
  not_possible: string | null;
  rahat_words: string | null;
  cards: unknown;
  answers: unknown;
};

export type TeamFitSaid = { side: "team" | "school"; who: string; kind: string; words: string; at: string };

export type TeamFitView = {
  id: string;
  from: string;
  school: string;
  words: string;
  sentOn: string;
  state: FitState;
  stateWords: string;
  /** "Answer by 8 AM on 10 December" (the morning after the India day it came to the team), or that it is late, while the request waits for the team's answer. */
  due: string | null;
  late: boolean;
  rahatWords: string | null;
  rule: FitRule | null;
  ruleWords: string | null;
  /** "Sunita sees IV-A's published marks (waiting)" */
  cards: string[];
  said: TeamFitSaid[];
  /** The team may answer it (sent, to_prepare or planned), as team_answer_fit_request() allows. */
  mayAnswer: boolean;
};

export type TeamFitList = {
  /** Waiting for the team's answer first (the soonest due first), then those the team answered and still holds, newest first. */
  open: TeamFitView[];
  /** The rest, newest first, at most REST_SHOWN. */
  rest: TeamFitView[];
  waiting: number;
};

/** How many settled requests the list shows under the open ones. */
export const REST_SHOWN = 50;

const isState = (s: string): s is FitState => (FIT_STATES as readonly string[]).includes(s);

function saidOf(answers: unknown): TeamFitSaid[] {
  if (!Array.isArray(answers)) return [];
  return answers.flatMap((a) => {
    if (!a || typeof a !== "object") return [];
    const { side, kind, words, at } = a as Record<string, unknown>;
    if ((side !== "team" && side !== "school") || typeof kind !== "string" || typeof words !== "string" || typeof at !== "string") return [];
    const team = side === "team";
    const kindWords = team ? (FIT_TEAM_COPY.answers[kind as TeamAnswer] ?? kind) : FIT_TEAM_COPY.herAnswer;
    return [{ side, who: team ? FIT_TEAM_COPY.teamSaid : FIT_TEAM_COPY.schoolSaid, kind: kindWords, words, at }];
  });
}

function cardsOf(cards: unknown): string[] {
  if (!Array.isArray(cards)) return [];
  return cards.flatMap((c) => {
    if (!c || typeof c !== "object") return [];
    const { title, status, outcome } = c as Record<string, unknown>;
    if (typeof title !== "string") return [];
    const statusWords = outcome === "failed" ? FIT_TEAM_COPY.cardFailed : (FIT_TEAM_COPY.cardStatus[String(status)] ?? String(status));
    return [`${title} (${statusWords})`];
  });
}

export function teamFitView(r: TeamFitRow, now: Date = new Date()): TeamFitView | null {
  if (!isState(r.state)) return null;
  const said = saidOf(r.answers);
  // Due the morning after the India day the request came to the team: when she
  // sent it, answered the team's question, or Rahat's preparing broke off and
  // handed it back. The database moves updated_at only with the state, so it is
  // that moment, as on her own page (lib/fit/read.ts).
  const due = answerDueBy(new Date(r.updated_at));
  const waiting = r.state === "sent";
  const late = waiting && now.getTime() >= due.getTime();
  const rule = isFitRule(r.not_possible) ? r.not_possible : null;
  return {
    id: r.id,
    from: FIT_TEAM_COPY.from(r.asker_name, r.school_name),
    school: r.school_name,
    words: r.words,
    sentOn: FIT_TEAM_COPY.sentOn(sentDay(r.sent_at)),
    state: r.state,
    stateWords: FIT_TEAM_COPY.states[r.state],
    due: waiting ? (late ? FIT_TEAM_COPY.late(dueWords(due)) : FIT_TEAM_COPY.dueBy(dueWords(due))) : null,
    late,
    rahatWords: r.rahat_words,
    rule,
    ruleWords: rule ? FIT_WORDS.rules[rule] : null,
    cards: cardsOf(r.cards),
    said,
    mayAnswer: teamMayAnswer(r.state),
  };
}

/** The team's list: what waits for its answer, what it still holds, and the rest. */
export function teamFitList(rows: readonly TeamFitRow[] | null, now: Date = new Date()): TeamFitList {
  const views = (rows ?? []).flatMap((r) => {
    const v = teamFitView(r, now);
    return v ? [{ v, dueAt: answerDueBy(new Date(r.updated_at)).getTime(), updated: Date.parse(r.updated_at) }] : [];
  });
  const waiting = views.filter((x) => x.v.state === "sent").sort((a, b) => a.dueAt - b.dueAt || a.v.id.localeCompare(b.v.id));
  const held = views.filter((x) => x.v.state !== "sent" && x.v.mayAnswer).sort((a, b) => b.updated - a.updated || a.v.id.localeCompare(b.v.id));
  const rest = views.filter((x) => !x.v.mayAnswer).sort((a, b) => b.updated - a.updated || a.v.id.localeCompare(b.v.id));
  return {
    open: [...waiting, ...held].map((x) => x.v),
    rest: rest.slice(0, REST_SHOWN).map((x) => x.v),
    waiting: waiting.length,
  };
}

/** The team's answer as the database takes it, or null. */
export function teamAnswerOf(value: unknown): TeamAnswer | null {
  return TEAM_ANSWERS.find((a) => a === value) ?? null;
}
