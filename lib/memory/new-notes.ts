/**
 * The notes colleagues added "For the record" about the children in a
 * person's classes, for "For your information" on their home page and in the
 * bell (lib/waiting/note-item.ts; the memory plan, Q3, option (a), the owner,
 * 30 October 2026): the child's Class teacher and the teachers who teach the
 * child are told, each with one item per note, and the writer is not. The
 * principal, the office, the counsellor and the admin read notes on the
 * child's page instead, unless they are also the child's Class teacher or
 * teach the child.
 *
 * Nothing new is stored, and no database function is needed: a note is
 * news for 30 days from its first version (INFO_DAYS), a correction keeps it
 * the same news, and a note marked no longer true, or removed by the admin,
 * leaves the list. Which children are "in the person's classes" is today's
 * answer, as for the children new to them (lib/school/new-in-my-classes.ts).
 *
 * Every read is the person's own, through row-level security: a teacher
 * reads the notes on record about the children their details rule reaches
 * (record_notes_read, migration 20261031120000), which is the children they
 * teach or look after. A failed read throws (readData), so the home page says
 * "couldn't load" rather than "nothing new".
 */

import type { createClient } from "@/lib/supabase/server";
import { readData } from "@/lib/supabase/read-guard";
import { istDayOf } from "@/lib/admissions/status-view";
import { addDays } from "@/lib/attendance/register";
import { sectionLabel } from "@/lib/school/labels";
import { heldToday, inSlices, readMyClasses } from "@/lib/school/new-in-my-classes";
import { INFO_DAYS } from "@/lib/waiting/information";

type ServerSupabase = Awaited<ReturnType<typeof createClient>>;

/** One version of a note on record, as far as telling someone about it goes. */
export type NoteVersion = {
  id: string;
  chain_id: string;
  replaces_id: string | null;
  replaced_at: string | null;
  student_id: string | null;
  writer_staff_id: string | null;
  writer_name: string;
  until_on: string | null;
  noted_at: string;
};

/** A note that is news to the person: who wrote it, about which child, and when it was first written. */
export type NewNote = {
  /** The note's chain: the same for every version, so a correction is not new news. */
  chainId: string;
  studentId: string;
  writerName: string;
  /** When its first version was written, an ISO time. */
  notedAt: string;
};

/** How many note versions one read asks for: the API's own cap (supabase/config.toml, max_rows). */
const VERSIONS_PAGE = 1000;

/** Whether a note first written at `notedAt` is still news on `today`: within the 30 days, counted in India. */
export const stillNews = (notedAt: string, today: string) => istDayOf(notedAt) > addDays(today, -INFO_DAYS);

/**
 * The notes that are news to the person, from the versions their read
 * returned: one per note, whose first version is within the 30 days and was
 * not written by them, and whose current version still holds (a note marked
 * no longer true shows closed on the child's page, so it is not news). The
 * newest first.
 */
export function newNotesFrom(versions: readonly NoteVersion[], { staffId, today }: { staffId: string; today: string }): NewNote[] {
  const chains = new Map<string, NoteVersion[]>();
  for (const v of versions) chains.set(v.chain_id, [...(chains.get(v.chain_id) ?? []), v]);
  const out: NewNote[] = [];
  for (const [chainId, all] of chains) {
    // The first version must be among the rows: a note begun before the
    // 30 days and corrected inside them is old news.
    const first = all.find((v) => v.replaces_id === null);
    const current = all.find((v) => v.replaced_at === null);
    if (!first || !current || !current.student_id) continue;
    if (first.writer_staff_id !== null && first.writer_staff_id === staffId) continue;
    if (current.until_on !== null) continue;
    if (!stillNews(first.noted_at, today)) continue;
    out.push({ chainId, studentId: current.student_id, writerName: current.writer_name, notedAt: first.noted_at });
  }
  return out.sort((a, b) => b.notedAt.localeCompare(a.notedAt) || a.chainId.localeCompare(b.chainId));
}

/**
 * Every version of a note on record about these children written since
 * `from`, a hundred children at a time, each slice read page by page in a
 * fixed order: the API answers at most 1,000 rows at a time
 * (supabase/config.toml, max_rows), and a busy week for a hundred children
 * could hold more, which would silently drop notes. It stops at an empty
 * page, as lib/register.ts does, so a smaller cap still reads every row. A
 * failed read throws (readData).
 */
export async function readNoteVersions(
  supabase: ServerSupabase,
  { schoolId, children, from }: { schoolId: string; children: readonly string[]; from: string },
): Promise<NoteVersion[]> {
  return inSlices(children, async (slice) => {
    const rows: NoteVersion[] = [];
    for (let at = 0; ; ) {
      const page =
        readData(
          await supabase
            .from("record_notes")
            .select("id, chain_id, replaces_id, replaced_at, student_id, writer_staff_id, writer_name, until_on, noted_at")
            .eq("school_id", schoolId)
            .in("student_id", slice)
            .gte("noted_at", from)
            .order("noted_at", { ascending: true })
            .order("id", { ascending: true })
            .range(at, at + VERSIONS_PAGE - 1),
        ) ?? [];
      if (page.length === 0) break;
      rows.push(...page);
      at += page.length;
    }
    return rows;
  });
}

/** A new note, ready to show: the child's name and Section, and whether the person is the child's Class teacher. */
export type NewNoteAbout = NewNote & { childName: string; sectionLabel: string; yourClass: boolean };

export async function readNewNotesInMyClasses(
  supabase: ServerSupabase,
  { schoolId, staffId, today }: { schoolId: string; staffId: string; today: string },
): Promise<NewNoteAbout[]> {
  const currentToday = heldToday(today);
  const { classSections, groups } = await readMyClasses(supabase, { schoolId, staffId, today });
  if (classSections.size === 0 && groups.length === 0) return [];

  // The children in those classes today: the Class teacher's Sections, and
  // the person's teaching groups.
  const [inSections, taught] = await Promise.all([
    classSections.size > 0
      ? supabase
          .from("enrollments")
          .select("student_id")
          .eq("school_id", schoolId)
          .in("section_id", [...classSections])
          .lte("valid_from", today)
          .or(currentToday)
          .then((r) => (readData(r) ?? []).map((e) => e.student_id))
      : Promise.resolve([] as string[]),
    inSlices(groups, async (slice) =>
      (
        readData(
          await supabase
            .from("subject_enrollments")
            .select("student_id")
            .eq("school_id", schoolId)
            .in("teaching_group_id", slice)
            .eq("status", "active")
            .lte("valid_from", today)
            .or(currentToday),
        ) ?? []
      ).map((e) => e.student_id),
    ),
  ]);
  const yourClass = new Set(inSections);
  const children = [...new Set([...inSections, ...taught])];
  if (children.length === 0) return [];

  // Every version written in the window, a day early so India's day decides
  // (stillNews); newNotesFrom keeps one per note.
  const from = `${addDays(today, -(INFO_DAYS + 1))}T00:00:00+05:30`;
  const versions = await readNoteVersions(supabase, { schoolId, children, from });
  const notes = newNotesFrom(versions, { staffId, today });
  if (notes.length === 0) return [];

  const ids = [...new Set(notes.map((n) => n.studentId))];
  const [students, places] = await Promise.all([
    supabase.from("students").select("id, full_name").eq("school_id", schoolId).in("id", ids).is("archived_at", null),
    supabase
      .from("enrollments")
      .select("student_id, section_id, sections(name, class_levels(name, short_name))")
      .eq("school_id", schoolId)
      .in("student_id", ids)
      .lte("valid_from", today)
      .or(currentToday),
  ]);
  const names = new Map((readData(students) ?? []).map((s) => [s.id, s.full_name]));
  const labels = new Map(
    (readData(places) ?? []).map((p) => {
      const levels = p.sections?.class_levels;
      return [
        p.student_id,
        p.sections && levels ? sectionLabel({ name: levels.name, shortName: levels.short_name }, p.sections.name) : "",
      ] as const;
    }),
  );
  return notes
    .filter((n) => names.has(n.studentId))
    .map((n) => ({
      ...n,
      childName: names.get(n.studentId)!,
      sectionLabel: labels.get(n.studentId) ?? "",
      yourClass: yourClass.has(n.studentId),
    }));
}
