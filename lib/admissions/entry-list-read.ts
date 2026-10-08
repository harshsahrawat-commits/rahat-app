/**
 * Reading an entry Class's first list (docs/admissions.md, step 16): the list
 * and its children as last built, how many claims of the Class are still to
 * check (a list is built only once none are), and the applications the
 * twins suggestion looks at. Everything is read through the person's own
 * client: the school's admin and whoever holds "admit children". A failed
 * read throws (readData), so the page says "couldn't load" rather than
 * showing an empty list.
 */

import type { createClient } from "@/lib/supabase/server";
import { readCount, readData } from "@/lib/supabase/read-guard";
import type { OfferEnd } from "./entry-offers";
import type { ClaimPoints, ListEntry, ListGroup, Outcome, TwinCandidate } from "./entry-lists";

type ServerSupabase = Awaited<ReturnType<typeof createClient>>;

/** An application stops counting for the lists once it is declined or withdrawn (build_entry_list). */
const GONE = "(declined,withdrawn)";

export type EntryListRow = {
  id: string;
  status: "draft" | "published";
  /** The version the page shows, which publishing must still match. */
  builtAt: string;
  builtBy: string | null;
  publishedAt: string | null;
  publishedBy: string | null;
  /** The email telling each family its child's place (step 17): when it began and finished, and how many it reached. */
  notice: { startedAt: string | null; at: string | null; sent: number; failed: number };
};

export type ListPage = {
  list: EntryListRow | null;
  entries: ListEntry[];
  /** Applications for the Class that are not declined or withdrawn. */
  applications: number;
  /** Their claims still to check. */
  unchecked: number;
  candidates: TwinCandidate[];
  /** The twins (or triplets) the office confirmed, by name. */
  twins: { set: string; names: string[] }[];
};

const childName = (a: { first_name: string; last_name: string | null }) => [a.first_name, a.last_name].filter(Boolean).join(" ");

export async function readListPage(supabase: ServerSupabase, schemeId: string, classLevelId: string): Promise<ListPage> {
  const [listResult, appsResult, twinsResult, uncheckedResult] = await Promise.all([
    supabase
      .from("entry_lists")
      .select("id, status, built_at, built_by, published_at, published_by, notice_started_at, noticed_at, notice_sent, notice_failed")
      .eq("scheme_id", schemeId)
      .eq("class_level_id", classLevelId)
      .eq("round", "first")
      .maybeSingle(),
    supabase
      .from("admission_applications")
      .select("id, reference, first_name, last_name, date_of_birth, entry_group, status")
      .eq("entry_scheme_id", schemeId)
      .eq("class_level_id", classLevelId),
    supabase.from("entry_twins").select("application_id, twin_set").eq("scheme_id", schemeId).eq("class_level_id", classLevelId),
    supabase
      .from("admission_application_claims")
      .select("id, admission_applications!inner(class_level_id, status)", { count: "exact", head: true })
      .eq("scheme_id", schemeId)
      .eq("status", "unchecked")
      .eq("admission_applications.class_level_id", classLevelId)
      .not("admission_applications.status", "in", GONE),
  ]);
  const list = readData(listResult);
  const apps = readData(appsResult) ?? [];
  const twinRows = readData(twinsResult) ?? [];
  const live = apps.filter((a) => a.status !== "declined" && a.status !== "withdrawn");
  const liveIds = live.map((a) => a.id);
  const staffIds = [list?.built_by, list?.published_by].filter((x): x is string => Boolean(x));

  const [entriesResult, peopleResult, staffResult, endsResult] = await Promise.all([
    list
      ? supabase
          .from("entry_list_entries")
          .select("application_id, seat_group, applied_group, points, breakdown, twin_set, outcome, place")
          .eq("list_id", list.id)
      : Promise.resolve({ data: [], error: null }),
    liveIds.length
      ? supabase.from("admission_application_people").select("application_id, phone, email").in("application_id", liveIds)
      : Promise.resolve({ data: [], error: null }),
    staffIds.length ? supabase.from("staff").select("id, full_name").in("id", staffIds) : Promise.resolve({ data: [], error: null }),
    // How offers on a published list ended (step 21a).
    list?.status === "published"
      ? supabase.from("entry_offer_ends").select("application_id, reason").eq("list_id", list.id)
      : Promise.resolve({ data: [], error: null }),
  ]);
  const entryRows = readData(entriesResult) ?? [];
  const ends = new Map((readData(endsResult) ?? []).map((e) => [e.application_id, e.reason as OfferEnd]));
  const peopleRows = readData(peopleResult) ?? [];
  const staffRows = readData(staffResult) ?? [];
  const appOf = new Map(apps.map((a) => [a.id, a]));
  const staffName = (id: string | null | undefined) => (id ? (staffRows.find((s) => s.id === id)?.full_name ?? null) : null);
  const setOf = new Map(twinRows.map((t) => [t.application_id, t.twin_set]));

  const entries = entryRows.map((e): ListEntry => {
    const a = appOf.get(e.application_id);
    return {
      applicationId: e.application_id,
      childName: a ? childName(a) : "",
      reference: a?.reference ?? "",
      seatGroup: e.seat_group as ListGroup,
      appliedGroup: e.applied_group as ListGroup,
      points: e.points,
      breakdown: Array.isArray(e.breakdown) ? (e.breakdown as ClaimPoints[]) : [],
      twinSet: e.twin_set,
      outcome: e.outcome as Outcome,
      place: e.place,
      after: a?.status === "accepted" ? "admitted" : (ends.get(e.application_id) ?? null),
    };
  });

  const sets = new Map<string, string[]>();
  for (const t of twinRows) {
    const a = appOf.get(t.application_id);
    if (a) sets.set(t.twin_set, [...(sets.get(t.twin_set) ?? []), childName(a)]);
  }

  return {
    list: list
      ? {
          id: list.id,
          status: list.status as EntryListRow["status"],
          builtAt: list.built_at,
          builtBy: staffName(list.built_by),
          publishedAt: list.published_at,
          publishedBy: staffName(list.published_by),
          notice: { startedAt: list.notice_started_at, at: list.noticed_at, sent: list.notice_sent ?? 0, failed: list.notice_failed ?? 0 },
        }
      : null,
    entries,
    applications: live.length,
    unchecked: readCount(uncheckedResult),
    candidates: live.map((a) => ({
      id: a.id,
      firstName: a.first_name,
      childName: childName(a),
      dateOfBirth: a.date_of_birth,
      group: a.entry_group ?? "general",
      contacts: peopleRows
        .filter((p) => p.application_id === a.id)
        .flatMap((p) => [p.phone, p.email?.toLowerCase() ?? null])
        .filter((c): c is string => Boolean(c)),
      twinSet: setOf.get(a.id) ?? null,
    })),
    twins: [...sets.entries()].map(([set, names]) => ({ set, names: names.sort((x, y) => x.localeCompare(y, "en-IN")) })),
  };
}
