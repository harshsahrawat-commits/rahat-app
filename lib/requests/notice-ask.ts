/**
 * "Ask in Messages" on a notice to one child's parents (requests, R10's
 * second part; the build plan's decision 6, 29 October 2026: "Ask for a
 * reply" on a one-child notice turns it into a request; taken without asking
 * on 9 November 2026: it opens a request conversation in place of the reply
 * box). A notice is one-way. When a member of staff wants the family to
 * answer, the notice form offers to write to them in Messages instead, where
 * every parent of the child on Rahat reads it and answers, and the two sides
 * can go back and forth (decision 21).
 *
 * The offer opens New message about the child (?child=, so the family is
 * chosen to begin with) and marked as coming from the notice (&from=notice).
 * Words the person had already typed on the notice go with them, through the
 * browser's session storage rather than the address, so a parent's private
 * matter never sits in a web address or a server's log: the notice form packs
 * them, and New message unpacks them once, for that child only, within a
 * request's limits, and only while fresh.
 *
 * Notices sent before this change keep their reply box until replies close
 * (`asks_reply`, the parent's reply route); no new notice asks for one.
 *
 * Pure: no Supabase, no React. The storage itself is touched by the two
 * forms, inside try/catch, since a browser may refuse it.
 */

import { isValidISODate } from "@/lib/dates";
import { REQUEST_LIMITS } from "./compose";

export const NOTICE_ASK_WORDS = {
  /** On "Write a notice", once one child is chosen. */
  form: {
    heading: "Need an answer from the family?",
    hint: (child: string) =>
      `A notice can't be answered. Ask ${child}'s parents in Messages instead: every parent of ${child} on Rahat can read it and answer, and you can write back.`,
    corrected: "The notice you withdrew asked the family for a reply. To ask them now, write to them in Messages.",
    button: "Ask in Messages",
    noParent: (child: string) => `${child}'s parents aren't on Rahat yet, so they can't answer in Messages.`,
    carried: "What you've written here goes with you.",
  },
  /** On New message, when the words came from the notice. */
  compose: {
    carried: "The words you wrote on the notice are below. Change them as you like before you send.",
  },
} as const;

/** Where the notice form keeps the words it hands to New message, for this browser tab only. */
export const NOTICE_ASK_KEY = "rahat:notice-ask";

/** How long handed-over words stay usable: long enough for one page load, never a later visit. */
const FRESH_MS = 10 * 60 * 1000;

/** New message about the child, marked as coming from a notice. */
export function noticeAskHref(school: string, childId: string): string {
  return `/${school}/messages/new?child=${encodeURIComponent(childId)}&from=notice`;
}

/** What the notice form hands over: its words so far, for one child. */
export type NoticeAsk = { childId: string; title: string; body: string; dueOn: string };

/** The handover as session storage keeps it, stamped with when it was made. */
export function packNoticeAsk(ask: NoticeAsk, now: number): string {
  return JSON.stringify({ ...ask, at: now });
}

/** The starting words for New message: a title, a message and a needed-by day, each possibly empty. */
export type CarriedWords = { title: string; body: string; neededBy: string };

/**
 * The handed-over words, when they were made for this child in the last ten
 * minutes: the title one line within a request title's length, the message
 * within a request's, and the deadline as the needed-by day while it has not
 * passed. Anything else, or nothing typed, is null.
 */
export function unpackNoticeAsk(raw: string | null, childId: string, now: number, today: string): CarriedWords | null {
  if (!raw) return null;
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof value !== "object" || value === null) return null;
  const v = value as Record<string, unknown>;
  if (typeof v.childId !== "string" || v.childId.toLowerCase() !== childId.toLowerCase()) return null;
  if (typeof v.at !== "number" || now - v.at < 0 || now - v.at > FRESH_MS) return null;
  const title = clip(typeof v.title === "string" ? v.title.trim().replace(/\s+/g, " ") : "", REQUEST_LIMITS.title);
  const body = clip(typeof v.body === "string" ? v.body.trim() : "", REQUEST_LIMITS.body);
  const due = typeof v.dueOn === "string" ? v.dueOn.trim() : "";
  const neededBy = due && isValidISODate(due) && due >= today ? due : "";
  if (!title && !body && !neededBy) return null;
  return { title, body, neededBy };
}

/** Text cut to a length, ending in "…" when it was cut. */
function clip(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}…`;
}
