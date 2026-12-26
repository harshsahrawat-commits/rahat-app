/**
 * The reads behind "Correct" beside a child's last day (#1871): the names
 * for the list correct_last_day() and preview_last_day() answer with
 * (migration 20261226210000), which carries ids for a Section and a subject
 * group and words for the rest, and the corrections already made to the day
 * that stands. The words are lib/leaving/correct-last-day.ts. A failed read
 * throws.
 */

import { istDayOf } from "@/lib/admissions/status-view";
import type { LastDayChange, LastDayCorrection, LastDayItem } from "@/lib/leaving/correct-last-day";
import { sectionLabel } from "@/lib/school/labels";
import type { createClient } from "@/lib/supabase/server";
import { readData } from "@/lib/supabase/read-guard";

type ServerSupabase = Awaited<ReturnType<typeof createClient>>;

/** What the two functions answer with (jsonb, so the generated types say only Json). */
type Answer = {
  changes: { item: LastDayItem; ref: string; title: string | null; was: string | null; now: string | null }[];
  missing: { item: LastDayItem; ref: string; title: string | null; why: string | null }[];
};

/** The database's list with each Section and subject group by name. */
export async function readLastDayChange(supabase: ServerSupabase, schoolId: string, answer: unknown): Promise<LastDayChange> {
  const { changes, missing } = answer as Answer;
  const refs = (...items: LastDayItem[]) => [...new Set([...changes, ...missing].filter((x) => items.includes(x.item)).map((x) => x.ref))];
  const sectionIds = refs("place", "move");
  const groupIds = refs("group");
  const [sections, groups] = await Promise.all([
    sectionIds.length > 0
      ? supabase.from("sections").select("id, name, class_levels(name, short_name)").eq("school_id", schoolId).in("id", sectionIds).then(readData)
      : [],
    groupIds.length > 0
      ? supabase.from("teaching_groups").select("id, name, subjects(name)").eq("school_id", schoolId).in("id", groupIds).then(readData)
      : [],
  ]);
  const names = new Map<string, string>([
    ...(sections ?? []).map(
      (s) =>
        [s.id, (s.class_levels ? sectionLabel({ name: s.class_levels.name, shortName: s.class_levels.short_name }, s.name) : s.name) ?? "a Section"] as const,
    ),
    ...(groups ?? []).map((g) => [g.id, g.name ?? g.subjects?.name ?? "a subject group"] as const),
  ]);
  const named = (x: { item: LastDayItem; ref: string; title: string | null }) => (x.item === "move" ? null : x.title) ?? names.get(x.ref) ?? "a Section";
  return {
    changes: changes.map((c) => ({ item: c.item, name: named(c), was: c.was, now: c.now })),
    missing: missing.map((m) => ({ item: m.item, name: named(m), on: m.item === "move" ? m.title : null, why: m.why })),
  };
}

/**
 * The child's certificates still being signed, those the person may read
 * (signing_reaches_me()): each is issued as it was sent, whatever the last
 * day becomes.
 */
export async function readCertificatesBeingSigned(supabase: ServerSupabase, r: { schoolId: string; studentId: string }): Promise<{ title: string; sentAt: string }[]> {
  const issues =
    readData(
      await supabase
        .from("issued_documents")
        .select("id, title")
        .eq("school_id", r.schoolId)
        .eq("student_id", r.studentId)
        .eq("kind", "certificate")
        .is("pdf_file_id", null),
    ) ?? [];
  if (issues.length === 0) return [];
  const open =
    readData(
      await supabase
        .from("document_signings")
        .select("issue_id, sent_at")
        .eq("school_id", r.schoolId)
        .in("issue_id", issues.map((i) => i.id))
        .is("completed_at", null)
        .is("withdrawn_at", null)
        .order("sent_at"),
    ) ?? [];
  const title = new Map(issues.map((i) => [i.id, i.title] as const));
  return open.map((g) => ({ title: title.get(g.issue_id) ?? "Certificate", sentAt: g.sent_at }));
}

/**
 * The corrections made to the last day that stands, newest first, for whoever
 * may read a leaver's days (student_last_days_staff_read); anyone else is
 * answered none.
 */
export async function readLastDayCorrections(supabase: ServerSupabase, r: { schoolId: string; studentId: string; leftOn: string }): Promise<LastDayCorrection[]> {
  const rows =
    readData(
      await supabase
        .from("student_last_days")
        .select("admission_id, last_day, was_last_day, why, recorded_by, recorded_at")
        .eq("school_id", r.schoolId)
        .eq("student_id", r.studentId)
        .order("recorded_at", { ascending: false }),
    ) ?? [];
  // An earlier stay's corrections are not this day's.
  const newest = rows[0];
  if (!newest || newest.last_day !== r.leftOn) return [];
  const mine = rows.filter((x) => x.admission_id === newest.admission_id);
  const people = [...new Set(mine.flatMap((x) => (x.recorded_by ? [x.recorded_by] : [])))];
  const staff = people.length > 0 ? (readData(await supabase.from("staff").select("id, full_name").eq("school_id", r.schoolId).in("id", people)) ?? []) : [];
  const nameOf = new Map(staff.map((p) => [p.id, p.full_name] as const));
  return mine.flatMap((x) =>
    x.was_last_day && x.why
      ? [{ was: x.was_last_day, lastDay: x.last_day, why: x.why, byName: (x.recorded_by && nameOf.get(x.recorded_by)) || null, on: istDayOf(x.recorded_at) }]
      : [],
  );
}
