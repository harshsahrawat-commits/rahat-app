/**
 * An entry-level application's offer on its first list (docs/admissions.md,
 * step 21a): its place, whether the list is up, the day the family has until
 * to complete the admission, and how the offer ended. The database decides
 * the same (entry_offer_state, migration 20261008160000) and has the last
 * word when the office admits or ends an offer; this reads it for the pages,
 * through the person's own client, which the admin and whoever holds "admit
 * children" may use.
 */

import type { createClient } from "@/lib/supabase/server";
import { readData } from "@/lib/supabase/read-guard";
import type { ListGroup } from "./entry-lists";

type ServerSupabase = Awaited<ReturnType<typeof createClient>>;

export type OfferEnd = "turned_down" | "lapsed" | "original_mismatch";

export type OfferView = {
  /** The first list exists and is published, and its day has come. */
  up: boolean;
  /** The first list's day. */
  firstListOn: string;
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

/** The day before the first list or step after the first list; else the closing day; null with neither. */
export function offerDeadline(steps: readonly { step: string; starts_on: string }[], firstListOn: string): string | null {
  const next = steps
    .filter((s) => (s.step === "second_list" || s.step === "later_list") && s.starts_on > firstListOn)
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
  const [listRow, stepRows] = await Promise.all([
    supabase.from("entry_lists").select("id, status").eq("scheme_id", app.entry_scheme_id).eq("class_level_id", app.class_level_id).eq("round", "first").maybeSingle(),
    supabase.from("entry_scheme_steps").select("step, starts_on").eq("scheme_id", app.entry_scheme_id),
  ]);
  const list = readData(listRow);
  const steps = readData(stepRows) ?? [];
  const firstListOn = steps.find((s) => s.step === "first_list")?.starts_on ?? "";
  const up = Boolean(list && list.status === "published" && firstListOn && firstListOn <= today);
  let entry: { outcome: string; place: number | null; seat_group: string } | null = null;
  let ended: OfferView["ended"] = null;
  if (list) {
    const [entryRow, endRow] = await Promise.all([
      supabase.from("entry_list_entries").select("outcome, place, seat_group").eq("list_id", list.id).eq("application_id", app.id).maybeSingle(),
      supabase.from("entry_offer_ends").select("reason, claim_kind, ended_at").eq("list_id", list.id).eq("application_id", app.id).maybeSingle(),
    ]);
    entry = readData(entryRow);
    const end = readData(endRow);
    if (end) ended = { reason: end.reason as OfferEnd, claimKind: end.claim_kind, at: end.ended_at };
  }
  // A draft list says nothing to the family yet; the office sees the place once it is published.
  const shown = list?.status === "published" ? entry : null;
  return {
    up,
    firstListOn,
    outcome: (shown?.outcome as OfferView["outcome"]) ?? null,
    place: shown?.place ?? null,
    seatGroup: (shown?.seat_group as ListGroup) ?? null,
    deadline: firstListOn ? offerDeadline(steps, firstListOn) : null,
    ended,
    open: up && shown?.outcome === "offered" && ended === null && !["accepted", "declined", "withdrawn"].includes(app.status),
  };
}
