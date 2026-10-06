/**
 * Reading a school's entry-level scheme (docs/admissions.md, step 13): Rahat's
 * checked list of criteria and, for one session, the scheme the school has
 * drafted or published, in the shape the set-up page edits
 * (./entry-scheme-rules.ts). Reads go through the person's own client: the
 * checked list is read by anyone signed in, a scheme by the school's admin
 * and whoever holds "admit children". A failed read throws (readData), so the
 * page says "couldn't load" rather than showing an empty scheme.
 */

import type { createClient } from "@/lib/supabase/server";
import { readData } from "@/lib/supabase/read-guard";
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
