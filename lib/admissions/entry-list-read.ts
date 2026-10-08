/**
 * Reading an entry Class's lists (docs/admissions.md, steps 16 and 21b): each
 * round the scheme has a day for, the one the page shows with its children as
 * last built, the list to build next, the seats children already keep (for a
 * later list), the offers on published lists still open, how many claims are
 * still to check (a list is built only once none are), and the applications
 * the twins suggestion looks at. Everything is read through the person's own
 * client: the school's admin and whoever holds "admit children". A failed
 * read throws (readData), so the page says "couldn't load" rather than
 * showing an empty list.
 */

import type { createClient } from "@/lib/supabase/server";
import { readCount, readData } from "@/lib/supabase/read-guard";
import { deadlinePassed, offerDeadline, type OfferEnd } from "./entry-offers";
import { LIST_GROUPS, nextRound, ROUND_STEP, ROUNDS, type ClaimPoints, type ListEntry, type ListGroup, type Outcome, type Round, type TwinCandidate } from "./entry-lists";

type ServerSupabase = Awaited<ReturnType<typeof createClient>>;

/** An application stops counting for the next list once it is declined, withdrawn or admitted (build_entry_list). */
const GONE = "(declined,withdrawn,accepted)";

export type EntryListRow = {
  id: string;
  round: Round;
  status: "draft" | "published";
  /** The version the page shows, which publishing must still match. */
  builtAt: string;
  builtBy: string | null;
  publishedAt: string | null;
  publishedBy: string | null;
  /** The email telling each family its child's place (step 17): when it began and finished, and how many it reached. */
  notice: { startedAt: string | null; at: string | null; sent: number; failed: number };
};

/** An offer on a published list that is neither taken up nor ended: a later list waits for it (publish_entry_list). */
export type OpenOffer = {
  applicationId: string;
  childName: string;
  reference: string;
  round: Round;
  /** The family's last day: the day before the next list, else the closing day. */
  deadline: string | null;
  /** The last day has passed, so the office may mark it lapsed. */
  lapsable: boolean;
};

export type ListPage = {
  /** The rounds the scheme has a day for, each with its day and its list when built. */
  rounds: { round: Round; on: string; list: EntryListRow | null }[];
  /** The round the page shows. */
  round: Round;
  /** The list to build next; null once every one is published. */
  next: Round | null;
  list: EntryListRow | null;
  entries: ListEntry[];
  /** For the next list: the seats children admitted from, or still holding an offer on, a published list keep, by group. */
  held: Record<ListGroup, number>;
  openOffers: OpenOffer[];
  /** Applications for the Class that are not declined or withdrawn. */
  applications: number;
  /** Their claims still to check. */
  unchecked: number;
  candidates: TwinCandidate[];
  /** The twins (or triplets) the office confirmed, by name. */
  twins: { set: string; names: string[] }[];
};

const childName = (a: { first_name: string; last_name: string | null }) => [a.first_name, a.last_name].filter(Boolean).join(" ");

/**
 * The page for one round (by default the latest list built, else the first).
 * `steps` are the scheme's dated steps; `today` is today in India.
 */
export async function readListPage(
  supabase: ServerSupabase,
  schemeId: string,
  classLevelId: string,
  options: { round?: Round; steps: readonly { step: string; startsOn: string }[]; today: string },
): Promise<ListPage> {
  const [listsResult, appsResult, twinsResult, uncheckedResult] = await Promise.all([
    supabase
      .from("entry_lists")
      .select("id, round, status, built_at, built_by, published_at, published_by, notice_started_at, noticed_at, notice_sent, notice_failed")
      .eq("scheme_id", schemeId)
      .eq("class_level_id", classLevelId),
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
  const listRows = readData(listsResult) ?? [];
  const apps = readData(appsResult) ?? [];
  const twinRows = readData(twinsResult) ?? [];
  const live = apps.filter((a) => a.status !== "declined" && a.status !== "withdrawn");
  const liveIds = live.map((a) => a.id);
  const staffIds = listRows.flatMap((l) => [l.built_by, l.published_by]).filter((x): x is string => Boolean(x));
  const published = listRows.filter((l) => l.status === "published");
  const publishedIds = published.map((l) => l.id);

  const [entriesResult, peopleResult, staffResult, endsResult] = await Promise.all([
    listRows.length
      ? supabase
          .from("entry_list_entries")
          .select("list_id, application_id, seat_group, applied_group, points, breakdown, twin_set, outcome, place")
          .in("list_id", listRows.map((l) => l.id))
      : Promise.resolve({ data: [], error: null }),
    liveIds.length
      ? supabase.from("admission_application_people").select("application_id, phone, email").in("application_id", liveIds)
      : Promise.resolve({ data: [], error: null }),
    staffIds.length ? supabase.from("staff").select("id, full_name").in("id", staffIds) : Promise.resolve({ data: [], error: null }),
    // How offers on the published lists ended (step 21a).
    publishedIds.length
      ? supabase.from("entry_offer_ends").select("list_id, application_id, reason").in("list_id", publishedIds)
      : Promise.resolve({ data: [], error: null }),
  ]);
  const allEntries = readData(entriesResult) ?? [];
  const endRows = readData(endsResult) ?? [];
  const endOf = (listId: string, appId: string) => endRows.find((e) => e.list_id === listId && e.application_id === appId)?.reason as OfferEnd | undefined;
  const peopleRows = readData(peopleResult) ?? [];
  const staffRows = readData(staffResult) ?? [];
  const appOf = new Map(apps.map((a) => [a.id, a]));
  const staffName = (id: string | null | undefined) => (id ? (staffRows.find((s) => s.id === id)?.full_name ?? null) : null);
  const setOf = new Map(twinRows.map((t) => [t.application_id, t.twin_set]));

  const toRow = (l: (typeof listRows)[number]): EntryListRow => ({
    id: l.id,
    round: l.round as Round,
    status: l.status as EntryListRow["status"],
    builtAt: l.built_at,
    builtBy: staffName(l.built_by),
    publishedAt: l.published_at,
    publishedBy: staffName(l.published_by),
    notice: { startedAt: l.notice_started_at, at: l.noticed_at, sent: l.notice_sent ?? 0, failed: l.notice_failed ?? 0 },
  });
  const dayOf = (r: Round) => options.steps.find((st) => st.step === ROUND_STEP[r])?.startsOn ?? null;
  const rounds = ROUNDS.flatMap((r) => {
    const on = dayOf(r);
    if (!on) return [];
    const row = listRows.find((l) => l.round === r);
    return [{ round: r, on, list: row ? toRow(row) : null }];
  });
  const next = nextRound(rounds.map((r) => r.round), new Set(published.map((l) => l.round as Round)));
  const built = rounds.filter((r) => r.list);
  const round = options.round && rounds.some((r) => r.round === options.round) ? options.round : (built.at(-1)?.round ?? "first");
  const list = rounds.find((r) => r.round === round)?.list ?? null;

  // Offers on published lists that still stand: they keep their seats on the next list, and an open one holds it back.
  const standing = allEntries.filter((e) => {
    const a = appOf.get(e.application_id);
    return publishedIds.includes(e.list_id) && e.outcome === "offered" && a && a.status !== "declined" && a.status !== "withdrawn" && !endOf(e.list_id, e.application_id);
  });
  const held = Object.fromEntries(LIST_GROUPS.map((g) => [g, standing.filter((e) => e.seat_group === g).length])) as Record<ListGroup, number>;
  const openOffers = standing
    .filter((e) => appOf.get(e.application_id)?.status !== "accepted")
    .map((e): OpenOffer => {
      const a = appOf.get(e.application_id)!;
      const r = listRows.find((l) => l.id === e.list_id)!.round as Round;
      const on = dayOf(r);
      const deadline = on ? offerDeadline(options.steps.map((st) => ({ step: st.step, starts_on: st.startsOn })), on) : null;
      return { applicationId: a.id, childName: childName(a), reference: a.reference, round: r, deadline, lapsable: deadlinePassed(deadline, options.today) };
    })
    .sort((x, y) => x.childName.localeCompare(y.childName, "en-IN"));

  const entries = allEntries
    .filter((e) => e.list_id === list?.id)
    .map((e): ListEntry => {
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
        // How the offer on this list ended; else admitted (from this list or a later one).
        after: list?.status === "published" ? (endOf(e.list_id, e.application_id) ?? (a?.status === "accepted" ? "admitted" : null)) : null,
      };
    });

  const sets = new Map<string, string[]>();
  for (const t of twinRows) {
    const a = appOf.get(t.application_id);
    if (a) sets.set(t.twin_set, [...(sets.get(t.twin_set) ?? []), childName(a)]);
  }

  return {
    rounds,
    round,
    next,
    list,
    entries,
    held,
    openOffers,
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
