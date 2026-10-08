/**
 * Reading a school's entry-level scheme (docs/admissions.md, step 13): Rahat's
 * checked list of criteria and, for one session, the scheme the school has
 * drafted or published, in the shape the set-up page edits
 * (./entry-scheme-rules.ts); and an entry-level application's claims against
 * it (step 14), for the application's page. Reads go through the person's own client: the
 * checked list is read by anyone signed in, a scheme by the school's admin
 * and whoever holds "admit children". A failed read throws (readData), so the
 * page says "couldn't load" rather than showing an empty scheme.
 */

import type { createClient } from "@/lib/supabase/server";
import { readCount, readData } from "@/lib/supabase/read-guard";
import { PAGE_SIZE, type ClaimStatus, type Finding, type Reason } from "./entry-claim-checks";
import { PROOF } from "./entry-claims";
import type { Band, ClassSeats, CriterionDraft, CriterionKind, Fill, GroupKind, SeatGroup, StepCode, StepDate } from "./entry-scheme-rules";

type ServerSupabase = Awaited<ReturnType<typeof createClient>>;

export async function readCriterionKinds(supabase: ServerSupabase): Promise<CriterionKind[]> {
  const rows =
    readData(
      await supabase.from("entry_criterion_kinds").select("code, label, hint, answer, choices, minority_only").order("sort_order"),
    ) ?? [];
  return rows.map((r) => ({
    code: r.code,
    label: r.label,
    hint: r.hint,
    answer: r.answer as CriterionKind["answer"],
    choices: (r.choices as CriterionKind["choices"]) ?? null,
    minorityOnly: r.minority_only,
  }));
}

export type EntryScheme = {
  id: string;
  status: "draft" | "published";
  publishedAt: string | null;
  /** The version the page shows, which publishing must still match. */
  updatedAt: string;
  classes: ClassSeats[];
  criteria: CriterionDraft[];
  steps: StepDate[];
};

/** A session's scheme, or null before anything is saved. */
export async function readEntryScheme(supabase: ServerSupabase, schoolId: string, sessionId: string): Promise<EntryScheme | null> {
  const scheme = readData(
    await supabase
      .from("entry_schemes")
      .select("id, status, published_at, updated_at")
      .eq("school_id", schoolId)
      .eq("session_id", sessionId)
      .maybeSingle(),
  );
  if (!scheme) return null;
  const [classes, groups, criteria, options, localities, steps] = await Promise.all([
    supabase.from("entry_scheme_classes").select("class_level_id, seats, general_fill").eq("scheme_id", scheme.id),
    supabase.from("entry_seat_groups").select("class_level_id, kind, seats, fill").eq("scheme_id", scheme.id),
    supabase.from("entry_criteria").select("id, kind, community, sort_order").eq("scheme_id", scheme.id).order("sort_order"),
    supabase.from("entry_criterion_options").select("id, criterion_id, label, choice, points, sort_order").eq("scheme_id", scheme.id).order("sort_order"),
    supabase.from("entry_localities").select("option_id, name").eq("scheme_id", scheme.id).order("name"),
    supabase.from("entry_scheme_steps").select("step, starts_on, ends_on").eq("scheme_id", scheme.id),
  ]);
  const kinds = new Map((await readCriterionKinds(supabase)).map((k) => [k.code, k]));
  const optionRows = readData(options) ?? [];
  const groupRows = readData(groups) ?? [];
  const localityRows = readData(localities) ?? [];
  return {
    id: scheme.id,
    status: scheme.status as EntryScheme["status"],
    publishedAt: scheme.published_at,
    updatedAt: scheme.updated_at,
    classes: (readData(classes) ?? []).map((c) => ({
      classLevelId: c.class_level_id,
      seats: c.seats,
      generalFill: c.general_fill as Fill,
      groups: groupRows
        .filter((g) => g.class_level_id === c.class_level_id)
        .map((g): SeatGroup => ({ kind: g.kind as GroupKind, seats: g.seats, fill: g.fill as SeatGroup["fill"] })),
    })),
    criteria: (readData(criteria) ?? []).map((c): CriterionDraft => {
      const own = optionRows.filter((o) => o.criterion_id === c.id);
      const answer = kinds.get(c.kind)?.answer ?? "yes";
      if (answer === "bands") {
        const bands: Band[] = own.map((o) => ({
          label: o.label,
          points: o.points,
          localities: localityRows.filter((l) => l.option_id === o.id).map((l) => l.name),
        }));
        return { kind: c.kind, answer, bands };
      }
      if (answer === "choice") {
        return { kind: c.kind, answer, choices: Object.fromEntries(own.map((o) => [o.choice ?? o.label, o.points])) };
      }
      return { kind: c.kind, answer: "yes", points: own[0]?.points ?? 0, ...(c.community ? { community: c.community } : {}) };
    }),
    steps: (readData(steps) ?? []).map((s) => ({ step: s.step as StepCode, startsOn: s.starts_on, endsOn: s.ends_on })),
  };
}

// ─── an application's claims (step 14) ──────────────────────────────────────

export type ApplicationClaim = {
  kind: string;
  /** Rahat's label for the criterion, such as "A brother or sister studies here". */
  label: string;
  /** The option claimed: a band, a choice or "Yes"; null for a group-only claim or a typed locality. */
  option: string | null;
  points: number | null;
  locality: string | null;
  typed: string | null;
  details: Record<string, string>;
  /** Its check (step 15): the decision, the reason for a refusal, a typed locality's band, and who decided. */
  status: ClaimStatus;
  reason: Reason | null;
  note: string | null;
  placed: string | null;
  placedPoints: number | null;
  byRahat: boolean;
  found: string | null;
  /** When the office saw the original and it matched (step 21a), at admission. */
  originalSeenAt: string | null;
};

/**
 * An entry-level application's claims, in the scheme's order (then any
 * group-only claim), with the most points the scheme gives, read through the
 * person's own client: the admin and whoever holds "admit children".
 */
export async function readApplicationClaims(
  supabase: ServerSupabase,
  applicationId: string,
  schemeId: string,
): Promise<{ claims: ApplicationClaim[]; max: number }> {
  const [claimRows, criteria, options, localities, kinds] = await Promise.all([
    supabase
      .from("admission_application_claims")
      .select("kind, option_id, locality_id, locality_typed, details, status, reason, note, placed_option_id, by_rahat, found, original_seen_at")
      .eq("application_id", applicationId),
    supabase.from("entry_criteria").select("id, kind, sort_order").eq("scheme_id", schemeId),
    supabase.from("entry_criterion_options").select("id, criterion_id, label, points").eq("scheme_id", schemeId),
    supabase.from("entry_localities").select("id, name").eq("scheme_id", schemeId),
    readCriterionKinds(supabase),
  ]);
  const criterionRows = readData(criteria) ?? [];
  const optionRows = readData(options) ?? [];
  const localityRows = readData(localities) ?? [];
  const order = (kind: string) => criterionRows.find((c) => c.kind === kind)?.sort_order ?? 100 + kinds.findIndex((k) => k.code === kind);
  const claims = (readData(claimRows) ?? [])
    .map((c): ApplicationClaim => {
      const option = optionRows.find((o) => o.id === c.option_id) ?? null;
      const placed = optionRows.find((o) => o.id === c.placed_option_id) ?? null;
      const details = c.details && typeof c.details === "object" && !Array.isArray(c.details) ? (c.details as Record<string, unknown>) : {};
      return {
        kind: c.kind,
        label: kinds.find((k) => k.code === c.kind)?.label ?? c.kind,
        option: option?.label ?? null,
        points: option?.points ?? null,
        locality: localityRows.find((l) => l.id === c.locality_id)?.name ?? null,
        typed: c.locality_typed,
        details: Object.fromEntries(Object.entries(details).filter((e): e is [string, string] => typeof e[1] === "string")),
        status: c.status as ClaimStatus,
        reason: (c.reason as Reason | null) ?? null,
        note: c.note,
        placed: placed?.label ?? null,
        placedPoints: placed?.points ?? null,
        byRahat: c.by_rahat,
        found: c.found,
        originalSeenAt: c.original_seen_at,
      };
    })
    .sort((a, b) => order(a.kind) - order(b.kind));
  const max = criterionRows.reduce((sum, c) => sum + Math.max(0, ...optionRows.filter((o) => o.criterion_id === c.id).map((o) => o.points)), 0);
  return { claims, max };
}

// ─── the claims page (step 15) ──────────────────────────────────────────────

export type ClaimOnPage = {
  id: string;
  kind: string;
  /** Rahat's label for the criterion. */
  label: string;
  status: ClaimStatus;
  reason: Reason | null;
  note: string | null;
  /** The option claimed and its points; null for a group-only claim or a typed locality. */
  option: string | null;
  points: number | null;
  locality: string | null;
  typed: string | null;
  placedOptionId: string | null;
  placed: string | null;
  placedPoints: number | null;
  details: Record<string, string>;
  finding: Finding | null;
  found: string | null;
  byRahat: boolean;
  decidedBy: string | null;
  decidedAt: string | null;
  application: {
    id: string;
    reference: string;
    childName: string;
    gender: string;
    address: string;
    locality: string | null;
    pincode: string;
    group: string | null;
    people: { relation: string; guardianRelation: string | null; name: string; phone: string | null; email: string | null }[];
  };
  /** The application's documents that bear on this claim: its proof, or the birth certificate for a girl child. */
  documents: { id: string; kind: string; n: number; path: string; type: string }[];
};

/**
 * One page of a Class's claims with the status asked for, oldest first, each
 * with what the office needs to decide it beside it: the family's answers,
 * address and parents, Rahat's finding, and the documents that prove it. Also
 * the counts of each status for the Class. Read through the person's own
 * client: the admin and whoever holds "admit children".
 */
export async function readClaimsPage(
  supabase: ServerSupabase,
  schemeId: string,
  classLevelId: string,
  status: ClaimStatus,
  page: number,
): Promise<{ claims: ClaimOnPage[]; total: number; counts: Record<ClaimStatus, number> }> {
  const base = () =>
    supabase
      .from("admission_application_claims")
      .select("id, admission_applications!inner(class_level_id)", { count: "exact", head: true })
      .eq("scheme_id", schemeId)
      .eq("admission_applications.class_level_id", classLevelId);
  const from = page * PAGE_SIZE;
  const [rowsResult, unchecked, accepted, refused, options, localities, kinds] = await Promise.all([
    supabase
      .from("admission_application_claims")
      .select(
        "id, kind, option_id, locality_id, locality_typed, details, status, reason, note, placed_option_id, by_rahat, decided_by, decided_at, finding, found, application_id, admission_applications!inner(id, reference, first_name, last_name, gender, address, locality, pincode, entry_group, class_level_id)",
        { count: "exact" },
      )
      .eq("scheme_id", schemeId)
      .eq("status", status)
      .eq("admission_applications.class_level_id", classLevelId)
      .order("created_at")
      .order("kind")
      .range(from, from + PAGE_SIZE - 1),
    base().eq("status", "unchecked"),
    base().eq("status", "accepted"),
    base().eq("status", "refused"),
    supabase.from("entry_criterion_options").select("id, label, points").eq("scheme_id", schemeId),
    supabase.from("entry_localities").select("id, name").eq("scheme_id", schemeId),
    readCriterionKinds(supabase),
  ]);
  const rows = readData(rowsResult) ?? [];
  const optionRows = readData(options) ?? [];
  const localityRows = readData(localities) ?? [];
  const appIds = [...new Set(rows.map((r) => r.application_id))];
  const staffIds = [...new Set(rows.map((r) => r.decided_by).filter((x): x is string => Boolean(x)))];
  const [people, documents, staff] = await Promise.all([
    appIds.length
      ? supabase.from("admission_application_people").select("application_id, relation, guardian_relation, full_name, phone, email").in("application_id", appIds).order("relation")
      : Promise.resolve({ data: [], error: null }),
    appIds.length
      ? supabase.from("admission_application_documents").select("id, application_id, kind, n, storage_path, content_type").in("application_id", appIds).order("kind").order("n")
      : Promise.resolve({ data: [], error: null }),
    staffIds.length ? supabase.from("staff").select("id, full_name").in("id", staffIds) : Promise.resolve({ data: [], error: null }),
  ]);
  const peopleRows = readData(people) ?? [];
  const documentRows = readData(documents) ?? [];
  const staffRows = readData(staff) ?? [];
  const optionOf = (id: string | null) => optionRows.find((o) => o.id === id) ?? null;

  const claims = rows.map((r): ClaimOnPage => {
    const app = r.admission_applications;
    const option = optionOf(r.option_id);
    const placed = optionOf(r.placed_option_id);
    const proof = PROOF[r.kind];
    const wanted = proof === "birth_certificate" ? "birth_certificate" : proof && proof !== "school_records" ? proof : null;
    const details = r.details && typeof r.details === "object" && !Array.isArray(r.details) ? (r.details as Record<string, unknown>) : {};
    return {
      id: r.id,
      kind: r.kind,
      label: kinds.find((k) => k.code === r.kind)?.label ?? r.kind,
      status: r.status as ClaimStatus,
      reason: (r.reason as Reason | null) ?? null,
      note: r.note,
      option: option?.label ?? null,
      points: option?.points ?? null,
      locality: localityRows.find((l) => l.id === r.locality_id)?.name ?? null,
      typed: r.locality_typed,
      placedOptionId: r.placed_option_id,
      placed: placed?.label ?? null,
      placedPoints: placed?.points ?? null,
      details: Object.fromEntries(Object.entries(details).filter((e): e is [string, string] => typeof e[1] === "string")),
      finding: (r.finding as Finding | null) ?? null,
      found: r.found,
      byRahat: r.by_rahat,
      decidedBy: staffRows.find((s) => s.id === r.decided_by)?.full_name ?? null,
      decidedAt: r.decided_at,
      application: {
        id: app.id,
        reference: app.reference,
        childName: [app.first_name, app.last_name].filter(Boolean).join(" "),
        gender: app.gender,
        address: app.address,
        locality: app.locality,
        pincode: app.pincode,
        group: app.entry_group,
        people: peopleRows
          .filter((p) => p.application_id === app.id)
          .map((p) => ({ relation: p.relation, guardianRelation: p.guardian_relation, name: p.full_name, phone: p.phone, email: p.email })),
      },
      documents: wanted
        ? documentRows
            .filter((d) => d.application_id === app.id && d.kind === wanted)
            .map((d) => ({ id: d.id, kind: d.kind, n: d.n, path: d.storage_path, type: d.content_type }))
        : [],
    };
  });
  return {
    claims,
    total: rowsResult.count ?? claims.length,
    counts: { unchecked: readCount(unchecked), accepted: readCount(accepted), refused: readCount(refused) },
  };
}
