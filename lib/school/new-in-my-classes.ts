/**
 * The children new to a person's classes (docs/admissions.md, step 12), shown
 * in "For your information" on their home page (lib/waiting/new-child-item.ts):
 * the children who joined the school in the last 30 days (the owner, 6 October
 * 2026) and are today in a Section the person is Class teacher of, or in a
 * teaching group they teach, so their teachers can help them settle in and
 * catch up.
 *
 * Nothing new is stored. A child is new to the school when the first place of
 * their admission began within the 30 days; their first day is that place's
 * first day, and "joined mid-session" when it falls after the first day of
 * its session. A child moved into the class from another Section within the
 * 30 days shows too, as "moved from 4-B" (the owner, 6 October 2026): their
 * place before ended as a Section change. A child promoted at the start of a
 * session is neither: their place before ended as promoted.
 *
 * Every read is the person's own: the school's staff read places, Sections,
 * sessions, responsibilities and teaching assignments, and a teacher reads the
 * children of the groups they teach (subject_enrollments_read). A failed read
 * throws (readData), so the home page says "couldn't load" rather than "no new
 * children".
 */

import { cache } from "react";
import type { createClient } from "@/lib/supabase/server";
import { readData } from "@/lib/supabase/read-guard";
import { sectionLabel } from "@/lib/school/labels";

type ServerSupabase = Awaited<ReturnType<typeof createClient>>;

/** How long a child counts as new: from their first day in the class, 30 days (the owner, 6 October 2026). */
export const NEW_FOR_DAYS = 30;

/** The earliest first day that is still new on `today` (YYYY-MM-DD): day 1 is the first day, day 30 the last. */
export function newSince(today: string): string {
  const [y, m, d] = today.split("-").map(Number);
  const since = new Date(Date.UTC(y!, m! - 1, d! - (NEW_FOR_DAYS - 1)));
  return since.toISOString().slice(0, 10);
}

/** Whether a child whose first day was `firstDay` is still new on `today`. */
export function isNew(firstDay: string, today: string): boolean {
  return firstDay <= today && firstDay >= newSince(today);
}

/**
 * When a child's place reached their teachers, for the "New" tag in "For
 * your information" (lib/waiting/information.ts): the moment it was recorded,
 * or the start of its first day in India when it was recorded ahead of it,
 * since a place shows only from its first day. An ISO time.
 */
export function arrivalOf(firstDay: string, recordedAt: string): string {
  return new Date(Math.max(Date.parse(`${firstDay}T00:00:00+05:30`), Date.parse(recordedAt))).toISOString();
}

export type NewChild = {
  studentId: string;
  name: string;
  sectionLabel: string;
  /** Joined the school, or moved here from another Section. */
  kind: "joined" | "moved";
  /** The first day of the child's first place at the school, or of their place here after a move. */
  since: string;
  /** Joined after the first day of the session. */
  midSession: boolean;
  /** The Section a moved child came from. */
  movedFrom: string | null;
  /** The child is in a Section the person is Class teacher of. */
  yourClass: boolean;
  /** When the child's place here reached the person (arrivalOf), an ISO time. */
  arrivedAt: string;
};

type Place = { student_id: string; admission_id: string; section_id: string; valid_from: string; created_at: string };
type AdmissionPlace = { admission_id: string; section_id: string; session_id: string; valid_from: string; status: string };
export type FreshPlace = Place &
  ({ kind: "joined"; since: string; sessionId: string } | { kind: "moved"; since: string; fromSection: string });

/**
 * Which of today's places are of children new to the class: the first place
 * of the child's admission began within the 30 days (joined the school), or
 * this place did and the one before it ended as a Section change (moved).
 * One answer per child, their Class teacher's Section first.
 */
export function newPlaces(
  places: readonly Place[],
  admissionPlaces: readonly AdmissionPlace[],
  classSections: ReadonlySet<string>,
  today: string,
): FreshPlace[] {
  const byAdmission = new Map<string, AdmissionPlace[]>();
  for (const p of admissionPlaces) byAdmission.set(p.admission_id, [...(byAdmission.get(p.admission_id) ?? []), p]);
  const byChild = new Map<string, FreshPlace>();
  for (const place of places) {
    const all = [...(byAdmission.get(place.admission_id) ?? [])].sort((a, b) => a.valid_from.localeCompare(b.valid_from));
    const first = all[0];
    if (!first) continue;
    const before = all.filter((p) => p.valid_from < place.valid_from).at(-1);
    let fresh: FreshPlace | null = null;
    if (isNew(first.valid_from, today)) fresh = { ...place, kind: "joined", since: first.valid_from, sessionId: first.session_id };
    else if (before?.status === "section_changed" && isNew(place.valid_from, today)) {
      fresh = { ...place, kind: "moved", since: place.valid_from, fromSection: before.section_id };
    }
    if (!fresh) continue;
    const held = byChild.get(place.student_id);
    if (!held || (!classSections.has(held.section_id) && classSections.has(place.section_id))) byChild.set(place.student_id, fresh);
  }
  return [...byChild.values()];
}

/** Runs one read per slice of ids, so a long list never makes an address too long to send. */
export async function inSlices<T>(ids: readonly string[], read: (slice: string[]) => PromiseLike<T[]>): Promise<T[]> {
  const out: T[] = [];
  for (let i = 0; i < ids.length; i += 100) out.push(...(await read(ids.slice(i, i + 100))));
  return out;
}

/** The person's classes today: the Sections they are Class teacher of, and the teaching groups they teach. */
export type MyClasses = { classSections: ReadonlySet<string>; groups: string[] };

/** A teaching assignment as readMyClasses() reads it: its group, and the last day of the group's school year. */
export type TaughtRow = { teaching_group_id: string; teaching_groups: { academic_sessions: { ends_on: string } | null } | null };

/**
 * The groups of assignments held on `today` that the person still teaches
 * then: an assignment with no end day runs only to its group's year's last
 * day, as the database's groups_i_teach() decides (#1454, #1462), so last
 * year's groups drop out once their year is over. The rows are already held
 * on `today` by their own dates.
 */
export function groupsTaughtOn(rows: readonly TaughtRow[], today: string): string[] {
  const out = new Set<string>();
  for (const r of rows) {
    const endsOn = r.teaching_groups?.academic_sessions?.ends_on;
    if (endsOn !== undefined && today <= endsOn) out.add(r.teaching_group_id);
  }
  return [...out];
}

/** A dated row held today: started, and not ended before today (valid_to is the last day). */
export const heldToday = (today: string) => `valid_to.is.null,valid_to.gte.${today}`;

/**
 * The Sections the person is Class teacher of today and the teaching groups
 * they teach today, from their own dated assignments, a group only until its
 * year's last day (groupsTaughtOn()). Also what tells them
 * of a new note on a child's record (lib/memory/new-notes.ts), so it is read
 * once per request for both (React's cache, by the same client and words).
 */
export function readMyClasses(
  supabase: ServerSupabase,
  { schoolId, staffId, today }: { schoolId: string; staffId: string; today: string },
): Promise<MyClasses> {
  return myClassesOnce(supabase, schoolId, staffId, today);
}

const myClassesOnce = cache(async (supabase: ServerSupabase, schoolId: string, staffId: string, today: string): Promise<MyClasses> => {
  const currentToday = heldToday(today);
  const [responsibilities, teaching] = await Promise.all([
    supabase
      .from("responsibility_assignments")
      .select("section_id")
      .eq("school_id", schoolId)
      .eq("staff_id", staffId)
      .eq("code", "class_teacher")
      .lte("valid_from", today)
      .or(currentToday),
    supabase
      .from("teaching_assignments")
      .select("teaching_group_id, teaching_groups(academic_sessions(ends_on))")
      .eq("school_id", schoolId)
      .eq("staff_id", staffId)
      .lte("valid_from", today)
      .or(currentToday),
  ]);
  const classSections = new Set(
    (readData(responsibilities) ?? []).map((r) => r.section_id).filter((id): id is string => id !== null),
  );
  const groups = groupsTaughtOn(readData(teaching) ?? [], today);
  return { classSections, groups };
});

export async function readNewInMyClasses(
  supabase: ServerSupabase,
  { schoolId, staffId, today }: { schoolId: string; staffId: string; today: string },
): Promise<NewChild[]> {
  const currentToday = heldToday(today);
  const since = newSince(today);
  const { classSections, groups } = await readMyClasses(supabase, { schoolId, staffId, today });

  // The children of the person's groups whose membership began in the 30 days:
  // a child joining a Section joins its groups the same day.
  const taught = await inSlices(groups, async (slice) =>
    (
      readData(
        await supabase
          .from("subject_enrollments")
          .select("student_id")
          .eq("school_id", schoolId)
          .in("teaching_group_id", slice)
          .eq("status", "active")
          .gte("valid_from", since)
          .lte("valid_from", today)
          .or(currentToday),
      ) ?? []
    ).map((r) => r.student_id),
  );
  const taughtIds = [...new Set(taught)];
  if (classSections.size === 0 && taughtIds.length === 0) return [];

  // Today's places that began in the 30 days, in those classes.
  const placesQuery = () =>
    supabase
      .from("enrollments")
      .select("student_id, admission_id, section_id, valid_from, created_at")
      .eq("school_id", schoolId)
      .gte("valid_from", since)
      .lte("valid_from", today)
      .or(currentToday);
  const places: Place[] = [
    ...(classSections.size > 0 ? (readData(await placesQuery().in("section_id", [...classSections])) ?? []) : []),
    ...(await inSlices(taughtIds, async (slice) => readData(await placesQuery().in("student_id", slice)) ?? [])),
  ];
  if (places.length === 0) return [];

  // Every place of those admissions, to find each one's first, and the one before a move.
  const admissionIds = [...new Set(places.map((p) => p.admission_id))];
  const admissionPlaces = await inSlices(admissionIds, async (slice) =>
    readData(
      await supabase
        .from("enrollments")
        .select("admission_id, section_id, session_id, valid_from, status")
        .eq("school_id", schoolId)
        .in("admission_id", slice),
    ) ?? [],
  );
  const fresh = newPlaces(places, admissionPlaces, classSections, today);
  if (fresh.length === 0) return [];

  const [students, sections, sessions] = await Promise.all([
    supabase
      .from("students")
      .select("id, full_name")
      .eq("school_id", schoolId)
      .in("id", fresh.map((p) => p.student_id))
      .is("archived_at", null),
    supabase
      .from("sections")
      .select("id, name, class_levels(name, short_name)")
      .eq("school_id", schoolId)
      .in("id", [...new Set(fresh.flatMap((p) => (p.kind === "moved" ? [p.section_id, p.fromSection] : [p.section_id])))]),
    supabase
      .from("academic_sessions")
      .select("id, starts_on")
      .eq("school_id", schoolId)
      .in("id", [...new Set(fresh.flatMap((p) => (p.kind === "joined" ? [p.sessionId] : [])))]),
  ]);
  const names = new Map((readData(students) ?? []).map((s) => [s.id, s.full_name]));
  const labels = new Map(
    (readData(sections) ?? []).map((s) => [
      s.id,
      s.class_levels ? sectionLabel({ name: s.class_levels.name, shortName: s.class_levels.short_name }, s.name) : "",
    ]),
  );
  const starts = new Map((readData(sessions) ?? []).map((s) => [s.id, s.starts_on]));

  return fresh
    .filter((p) => names.has(p.student_id))
    .map((p): NewChild => {
      const startsOn = p.kind === "joined" ? starts.get(p.sessionId) : undefined;
      return {
        studentId: p.student_id,
        name: names.get(p.student_id)!,
        sectionLabel: labels.get(p.section_id) ?? "",
        kind: p.kind,
        since: p.since,
        midSession: startsOn !== undefined && p.since > startsOn,
        movedFrom: p.kind === "moved" ? (labels.get(p.fromSection) ?? "") : null,
        yourClass: classSections.has(p.section_id),
        arrivedAt: arrivalOf(p.valid_from, p.created_at),
      };
    })
    .sort((a, b) => b.since.localeCompare(a.since) || a.name.localeCompare(b.name));
}
