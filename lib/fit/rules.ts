/**
 * The rules of Fit my school a screen works out before or after it asks the
 * database (migration 20261223010000; docs/fit-my-school.md): the words
 * checked before a Send, the database's refusals in words, where a request
 * shows it stands, when the Rahat team's answer is due, and which requests
 * Rahat still has to read. Pure, so a test reads them without a database. The
 * database checks everything again: these only spare a round trip and put its
 * answers into words.
 */

import { FIT_MAX, FIT_RULES, FIT_WORDS, type FitRule, type FitState } from "./words";

export type CheckedWords = { ok: true; words: string } | { ok: false; error: string };

/** The words as they will be kept (trimmed), or why they cannot be sent. */
export function checkFitWords(input: unknown): CheckedWords {
  const words = typeof input === "string" ? input.trim() : "";
  if (words === "") return { ok: false, error: FIT_WORDS.errors.empty };
  if (words.length > FIT_MAX) return { ok: false, error: FIT_WORDS.errors.tooLong };
  return { ok: true, words };
}

/** A refusal from the database's Fit my school functions in the admin's words, by its hint. Anything else is "try again". */
export function fitRefusal(hint: string | null | undefined): string {
  switch (hint) {
    case "fit_empty":
      return FIT_WORDS.errors.empty;
    case "fit_too_long":
      return FIT_WORDS.errors.tooLong;
    case "fit_too_many":
      return FIT_WORDS.errors.tooMany;
    case "fit_not_admin":
      return FIT_WORDS.errors.notAdmin;
    case "fit_not_open":
      return FIT_WORDS.errors.notOpen;
    default:
      return FIT_WORDS.errors.failed;
  }
}

/** Whether a value is one of the three protective rules. */
export function isFitRule(value: unknown): value is FitRule {
  return typeof value === "string" && (FIT_RULES as readonly string[]).includes(value);
}

/** The state a request shows: the team having asked Rahat to prepare it is still Sent to her, until Rahat's card is Ready. */
export function shownState(state: FitState): Exclude<FitState, "to_prepare"> {
  return state === "to_prepare" ? "sent" : state;
}

/** Whether a request is still with the Rahat team, so she may withdraw it and it shows when the answer is due. */
export function withTheTeam(state: FitState): boolean {
  return state === "sent" || state === "to_prepare";
}

/** Whether the Rahat team's question on a request waits for her, so the page offers Answer. */
export function waitsForHerAnswer(state: FitState): boolean {
  return state === "question";
}

/** The Rahat team's four answers to a request (team_answer_fit_request): a question back, planned, not possible, or prepare the change. */
export const TEAM_ANSWERS = ["question", "planned", "not_possible", "prepare"] as const;
export type TeamAnswer = (typeof TEAM_ANSWERS)[number];

/**
 * Whether the Rahat team may answer a request: one with the team, one it
 * asked Rahat to prepare (a second answer replaces the first), or one it
 * planned (once built, the team prepares it). Never one Rahat or the admin
 * has settled, or one waiting for her answer.
 */
export function teamMayAnswer(state: FitState): boolean {
  return state === "sent" || state === "to_prepare" || state === "planned";
}

const IST_OFFSET_MS = 330 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
/** The hour, India time, by which the Rahat team's nightly answers are ready (the plan, section 5). */
export const ANSWER_HOUR = 8;

/**
 * When the Rahat team's answer to a request is due: 8 AM India time on the
 * day after the India day it came to the team. The team answers each day's
 * requests overnight, so one sent at 2 PM on 9 December is answered by 8 AM
 * on 10 December (the plan's check 4), and one sent at 1 AM or 7:45 AM on
 * 10 December by 8 AM on 11 December, as the page's "by the next morning"
 * says (the coordinator, 22 December 2026; a choice Harsh can change).
 */
export function answerDueBy(sentAt: Date): Date {
  const local = sentAt.getTime() + IST_OFFSET_MS;
  const dayStart = Math.floor(local / DAY_MS) * DAY_MS;
  return new Date(dayStart + DAY_MS + ANSWER_HOUR * 60 * 60 * 1000 - IST_OFFSET_MS);
}

/** "8 AM on 10 December", India time, for the line under a request still with the team. */
export function dueWords(due: Date): string {
  const day = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "long", timeZone: "Asia/Kolkata" }).format(due);
  return `${ANSWER_HOUR} AM on ${day}`;
}

/** The day a request was sent, in India ("9 December 2026"). */
export function sentDay(sentAt: string): string {
  const moment = new Date(sentAt);
  if (Number.isNaN(moment.getTime())) return sentAt;
  return new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" }).format(moment);
}

/**
 * Whether Rahat still has to read a request: one just sent that no reading
 * has kept yet, or one the Rahat team asked Rahat to prepare. A request the
 * team or the admin has answered since is the team's, and is not read again
 * by itself.
 */
export function needsReading(r: { state: FitState; readings: number; answers: number }): boolean {
  if (r.state === "to_prepare") return true;
  return r.state === "sent" && r.readings === 0 && r.answers === 0;
}
