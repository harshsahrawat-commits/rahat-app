/**
 * A person's own promises as items of "Waiting for you" and the bell (the
 * memory plan, pull request 7; Q1, the owner's answer of 30 October
 * 2026): a note with a By date ("Send the PTM slips", by Friday) is a job
 * like any other. It enters the bell two school days before its date (the
 * list's own rule, lib/waiting/items.ts), reads "Overdue" after it, and goes
 * when the person presses Done, which marks the promise done in their diary.
 * It is also listed on My memory. A note with no date never enters the list.
 *
 * A promise Rahat picked up from one of the person's notes (the memory plan,
 * pull request 9) says so, and carries "Not a promise" beside Done, which
 * takes it off for good.
 *
 * Only the person reads their promises: the rows come from their own diary
 * (personal_memory's row rule: its owner, while on the school's staff).
 *
 * Pure: no Supabase, no React.
 */

import { istDayOf } from "@/lib/admissions/status-view";
import type { WaitingItem } from "./items";

export const PROMISE_ITEM_COPY = {
  detail: "Your promise, from My memory",
  byRahat: "Rahat picked this up from your note",
  done: "Done",
  doneLabel: (what: string) => `Done: ${what}`,
  notAPromise: "Not a promise",
  notAPromiseLabel: (what: string) => `Not a promise: ${what}`,
  saving: "Saving…",
} as const;

/** One of the person's open promises: not done, still true, with a date; `source` is 'rahat' for one Rahat picked up. */
export type OpenPromise = { id: string; body: string; due_on: string; noted_at: string; source?: string };

/** How much of a promise's words the card shows. */
const SHOWN = 120;

function firstLine(body: string): string {
  const line = body.split("\n")[0]!.trim();
  return line.length > SHOWN ? `${line.slice(0, SHOWN - 1).trimEnd()}…` : line;
}

export function promiseItem(slug: string, p: OpenPromise): WaitingItem {
  const byRahat = p.source === "rahat";
  return {
    key: `promise:${p.id}`,
    what: firstLine(p.body),
    detail: byRahat ? PROMISE_ITEM_COPY.byRahat : PROMISE_ITEM_COPY.detail,
    dueOn: p.due_on,
    arrivedOn: istDayOf(p.noted_at),
    // Rahat's own reminder of the person's own promise, not something sent to them.
    arrived: null,
    urgent: false,
    href: `/${slug}/memory#promises`,
    action: PROMISE_ITEM_COPY.done,
    promise: p.id,
    ...(byRahat ? { promiseByRahat: true } : {}),
  };
}
