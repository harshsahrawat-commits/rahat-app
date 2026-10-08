/**
 * An entry-level application's offer on its lists (docs/admissions.md, steps
 * 21a and 21b): its place on the latest list that is up (before any is, the
 * first), whether that list is up, the day the family has until to complete
 * the admission, and how the offer ended. The database decides the same
 * (entry_offer_state, migrations 20261008160000 and 20261008180000) and has
 * the last word when the office admits or ends an offer; this reads it for
 * the pages, through the person's own client, which the admin and whoever
 * holds "admit children" may use.
 */

import type { createClient } from "@/lib/supabase/server";
import { readData } from "@/lib/supabase/read-guard";
import { ROUND_STEP, ROUNDS, type ListGroup, type Round } from "./entry-lists";

type ServerSupabase = Awaited<ReturnType<typeof createClient>>;

export type OfferEnd = "turned_down" | "lapsed" | "original_mismatch";

export type OfferView = {
  /** Which list the place is on: the latest one that is up, else the first. */
  round: Round;
  /** That list is published, and its day has come. */
  up: boolean;
  /** That list's day. */
  listOn: string;
  /** The next list's day; null when that list is the scheme's last. */
  nextOn: string | null;
  /** Null until a list is built with the child on it. */
  outcome: "offered" | "waiting" | "draw" | null;
  place: number | null;
  seatGroup: ListGroup | null;
  /** The last day to complete the admission: the day before the next list, else the closing day. */
  deadline: string | null;
  ended: { reason: OfferEnd; claimKind: string | null; at: string } | null;
  /** Offered on a list that is up, not ended, and the application still open. */
  open: boolean;
};

const DAY = 86_400_000;
const dayBefore = (iso: string) => new Date(Date.parse(`${iso}T00:00:00Z`) - DAY).toISOString().slice(0, 10);

/** The day before the next list after a list's day; after the last list, the closing day; null with neither. */
export function offerDeadline(steps: readonly { step: string; starts_on: string }[], listOn: string): string | null {
  const next = steps
    .filter((s) => (s.step === "second_list" || s.step === "later_list") && s.starts_on > listOn)
    .map((s) => s.starts_on)
    .sort()[0];
  if (next) return dayBefore(next);
  return steps.find((s) => s.step === "closing")?.starts_on ?? null;
}

/** Whether the family's time has passed, in India: the office may mark the seat lapsed from the day after. */
export const deadlinePassed = (deadline: string | null, today: string) => deadline !== null && today > deadline;

/** The offer as the pages show it; null for an application that is not entry-level. */
export async function readOffer(
  supabase: ServerSupabase,
  app: { id: string; status: string; entry_scheme_id: string | null; class_level_id: string },
  today: string,
): Promise<OfferView | null> {
  if (!app.entry_scheme_id) return null;
  const [listRows, stepRows, entryRows, endRows] = await Promise.all([
    supabase.from("entry_lists").select("id, round, status").eq("scheme_id", app.entry_scheme_id).eq("class_level_id", app.class_level_id),
    supabase.from("entry_scheme_steps").select("step, starts_on").eq("scheme_id", app.entry_scheme_id),
    supabase.from("entry_list_entries").select("list_id, outcome, place, seat_group").eq("application_id", app.id),
    supabase.from("entry_offer_ends").select("list_id, reason, claim_kind, ended_at").eq("application_id", app.id),
  ]);
  const steps = readData(stepRows) ?? [];
  const entries = readData(entryRows) ?? [];
  const ends = readData(endRows) ?? [];
  const dayOf = (r: Round) => steps.find((s) => s.step === ROUND_STEP[r])?.starts_on ?? "";
  // The lists the child is on, each with whether it is up; the latest that is up, else the first.
  const mine = (readData(listRows) ?? [])
    .map((l) => ({ ...l, round: l.round as Round, on: dayOf(l.round as Round), entry: entries.find((e) => e.list_id === l.id) }))
    .filter((l) => l.entry)
    .map((l) => ({ ...l, up: l.status === "published" && Boolean(l.on) && l.on <= today }))
    .sort((x, y) => ROUNDS.indexOf(x.round) - ROUNDS.indexOf(y.round));
  const list = mine.filter((l) => l.up).at(-1) ?? mine[0] ?? null;
  const end = list ? ends.find((e) => e.list_id === list.id) : undefined;
  const ended: OfferView["ended"] = end ? { reason: end.reason as OfferEnd, claimKind: end.claim_kind, at: end.ended_at } : null;
  // A draft list says nothing to the family yet; the office sees the place once it is published.
  const shown = list?.status === "published" ? list.entry : null;
  const listOn = list?.on || dayOf("first");
  const round = list?.round ?? "first";
  const nextOn = ROUNDS.slice(ROUNDS.indexOf(round) + 1).map(dayOf).find(Boolean) ?? null;
  return {
    round,
    up: list?.up ?? false,
    listOn,
    nextOn,
    outcome: (shown?.outcome as OfferView["outcome"]) ?? null,
    place: shown?.place ?? null,
    seatGroup: (shown?.seat_group as ListGroup) ?? null,
    deadline: listOn ? offerDeadline(steps, listOn) : null,
    ended,
    open: Boolean(list?.up) && shown?.outcome === "offered" && ended === null && !["accepted", "declined", "withdrawn"].includes(app.status),
  };
}
