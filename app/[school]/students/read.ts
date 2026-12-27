/**
 * The reads behind the Students page (#445): the register's true count, this
 * session's Sections with how many children each has today, one opened
 * Section's children, a search by name or admission number (and, for Rahat,
 * by how a name sounds), and the children in no Section today, a page at a
 * time.
 *
 * The page used to send every child the school has ever had at once (4.8 MB
 * at NextGen's 3,500 children); now it sends the Sections and their counts,
 * and children only for what the person opens or searches. Counts are still
 * the database's: the register's from an exact count, each Section's from its
 * places today, read past PostgREST's row cap a page at a time.
 *
 * Every member of staff reads children and their places (students_select_staff,
 * enrollments_read) from their joining day, so everyone sees the same page;
 * before it they read none (#1580), and the page says when the children open
 * (readFirstDayAhead). A failed read throws
 * (readData, readCount) to the "Couldn't load this." screen, never a short
 * list posing as the whole one.
 *
 * Server-only.
 */

import { compareRoll } from "@/lib/attendance/register";
import { fetchRegisterRows } from "@/lib/register";
import { firstDayAhead } from "@/lib/school/joined";
import { sectionLabel } from "@/lib/school/labels";
import { soundPattern, soundsLike, soundWords } from "@/lib/speech/heard-names";
import type { StaffActor } from "@/lib/school/staff-actor";
import { readCount, readData } from "@/lib/supabase/read-guard";
import type { NotConfirmedRow } from "./confirmation";
import { OTHERS_PAGE, SEARCH_LIMIT } from "./copy";
import { placeOf, type Place, type Stint } from "./place";

// What we ask PostgREST for in one response; it may hand back fewer.
const PAGE_SIZE = 1000;
// Children whose places one request reads: a short enough address (#442),
// and few enough places to stay under one response's cap.
const IDS_PER_READ = 50;

type SectionNames = { name: string | null; class_levels: { name: string; short_name: string } | null } | null;

/** What these reads need of the person: their sign-in and school. The admin's report card page searches children too (app/actions/setup-card-fill.ts), and so does Rahat (lib/agent/tools/children.ts). */
export type Reader = Pick<StaffActor, "supabase" | "schoolId">;

const labelOf = (s: SectionNames) =>
  s?.class_levels ? sectionLabel({ name: s.class_levels.name, shortName: s.class_levels.short_name }, s.name) : null;

/**
 * Every row of a read, page by page until an empty page (lib/register.ts says
 * why a short page proves nothing). `page` builds the same ordered query for
 * the rows from..to.
 */
async function allRows<T>(page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; ) {
    const got = readData(await page(from, from + PAGE_SIZE - 1)) ?? [];
    if (got.length === 0) break;
    rows.push(...got);
    from += got.length;
  }
  return rows;
}

/**
 * The person's first day at the school while it is still to come, or null
 * once they have joined. Before it the database shows them no child
 * (staff_has_joined(), #1580), so the page says when the children open
 * rather than that the register is empty. The admin account counts from the
 * day it is set up. supabase/rls.integration.test.ts compares this answer
 * with staff_has_joined() on a real database.
 */
export async function readFirstDayAhead(actor: Pick<StaffActor, "supabase" | "staffId">, today: string): Promise<string | null> {
  const me = readData(await actor.supabase.from("staff").select("role, joined_on").eq("id", actor.staffId).maybeSingle());
  return me ? firstDayAhead(me, today) : null;
}

export type SectionCount = { id: string; label: string; count: number; /** The children in it today. */ ids: string[] };
export type ClassRow = { name: string; sections: SectionCount[] };

export type Overview = {
  /** Every child on the register who is not archived. */
  registerCount: number;
  /** The school's board, as the school wrote it: a CBSE school has Board registration. */
  board: string | null;
  /** False when the school has no current session. */
  hasSession: boolean;
  /** This session's Classes in the school's order, each with its Sections. */
  classes: ClassRow[];
  /** The children in one of this session's Sections today. */
  placedIds: ReadonlySet<string>;
};

/** The count, and this session's Sections with their children today. */
export async function readOverview(actor: StaffActor, today: string): Promise<Overview> {
  const { supabase, schoolId } = actor;
  const [counted, school] = await Promise.all([
    supabase.from("students").select("id", { count: "exact", head: true }).eq("school_id", schoolId).is("archived_at", null),
    supabase.from("schools").select("current_session_id, board").eq("id", schoolId).maybeSingle(),
  ]);
  const registerCount = readCount(counted);
  const { current_session_id: sessionId = null, board = null } = readData(school) ?? {};
  if (!sessionId) return { registerCount, board, hasSession: false, classes: [], placedIds: new Set() };

  const [sections, places] = await Promise.all([
    supabase
      .from("sections")
      .select("id, name, class_levels(name, short_name, sort_order)")
      .eq("school_id", schoolId)
      .eq("session_id", sessionId),
    // Today's places in this session's Sections, of children not archived.
    allRows((from, to) =>
      supabase
        .from("enrollments")
        .select("student_id, section_id, students!inner(archived_at)")
        .eq("school_id", schoolId)
        .eq("session_id", sessionId)
        .lte("valid_from", today)
        .or(`valid_to.is.null,valid_to.gte.${today}`)
        .is("students.archived_at", null)
        .order("id", { ascending: true })
        .range(from, to),
    ),
  ]);

  const perSection = new Map<string, Set<string>>();
  const placedIds = new Set<string>();
  for (const p of places) {
    placedIds.add(p.student_id);
    const set = perSection.get(p.section_id) ?? new Set<string>();
    set.add(p.student_id);
    perSection.set(p.section_id, set);
  }

  const classes: ClassRow[] = [];
  const sorted = (readData(sections) ?? [])
    .filter((s) => s.class_levels)
    .sort(
      (a, b) =>
        a.class_levels!.sort_order - b.class_levels!.sort_order ||
        (a.name ?? "").localeCompare(b.name ?? "", "en", { numeric: true }),
    );
  for (const s of sorted) {
    const name = s.class_levels!.name;
    let row = classes.at(-1);
    if (!row || row.name !== name) {
      row = { name, sections: [] };
      classes.push(row);
    }
    row.sections.push({ id: s.id, label: labelOf(s)!, count: perSection.get(s.id)?.size ?? 0, ids: [...(perSection.get(s.id) ?? [])] });
  }
  return { registerCount, board, hasSession: true, classes, placedIds };
}

export type SectionChild = { id: string; name: string; admissionNo: string | null; rollNo: string | null };

/** The children in one Section today, in roll order. Rahat's own tools read it too (lib/agent/tools/children.ts). */
export async function readSectionChildren(actor: Reader, sectionId: string, today: string): Promise<SectionChild[]> {
  const { supabase, schoolId } = actor;
  const rows = await allRows((from, to) =>
    supabase
      .from("enrollments")
      .select("roll_no, students!inner(id, full_name, admission_no, archived_at)")
      .eq("school_id", schoolId)
      .eq("section_id", sectionId)
      .lte("valid_from", today)
      .or(`valid_to.is.null,valid_to.gte.${today}`)
      .is("students.archived_at", null)
      .order("id", { ascending: true })
      .range(from, to),
  );
  return rows
    .map((r) => ({ id: r.students.id, name: r.students.full_name, admissionNo: r.students.admission_no, rollNo: r.roll_no }))
    .sort((a, b) => compareRoll(a, b));
}

export type ChildWithPlace = { id: string; name: string; admissionNo: string | null; place: Place };

/** Where each of these children is today (place.ts), a few at a time. */
async function placesOf(actor: Reader, ids: readonly string[], today: string): Promise<Map<string, Place>> {
  const { supabase, schoolId } = actor;
  const chunks: string[][] = [];
  for (let i = 0; i < ids.length; i += IDS_PER_READ) chunks.push(ids.slice(i, i + IDS_PER_READ));
  const reads = await Promise.all(
    chunks.map((chunk) =>
      allRows((from, to) =>
        supabase
          .from("enrollments")
          .select("student_id, valid_from, valid_to, status, sections(name, class_levels(name, short_name), academic_sessions(ends_on))")
          .eq("school_id", schoolId)
          .in("student_id", chunk)
          .order("id", { ascending: true })
          .range(from, to),
      ),
    ),
  );
  const stints = new Map<string, Stint[]>();
  for (const row of reads.flat()) {
    const label = labelOf(row.sections);
    if (!label) continue;
    const list = stints.get(row.student_id) ?? [];
    // An open place lasts at most to its session's last day (enrollments_guard),
    // so next session's place can start while this one is still open.
    const lastDay = row.valid_to ?? row.sections?.academic_sessions?.ends_on ?? null;
    list.push({ validFrom: row.valid_from, validTo: lastDay, status: row.status, label });
    stints.set(row.student_id, list);
  }
  return new Map(ids.map((id) => [id, placeOf(stints.get(id) ?? [], today)]));
}

/** A literal text for ilike: its wildcards and backslash escaped. */
const literally = (text: string) => text.replace(/[\\%_]/g, (c) => `\\${c}`);

/**
 * Children on the register whose name holds `q`, or whose admission number
 * starts with it, in name order, with where each is today. At most
 * SEARCH_LIMIT; `more` says there were others.
 */
export async function searchChildren(
  actor: Reader,
  q: string,
  today: string,
): Promise<{ children: ChildWithPlace[]; more: boolean }> {
  const { supabase, schoolId } = actor;
  const base = () =>
    supabase
      .from("students")
      .select("id, full_name, admission_no")
      .eq("school_id", schoolId)
      .is("archived_at", null)
      .order("full_name", { ascending: true })
      .order("id", { ascending: true })
      .limit(SEARCH_LIMIT + 1);
  const [byName, byNumber] = await Promise.all([
    base().ilike("full_name", `%${literally(q)}%`),
    base().ilike("admission_no", `${literally(q)}%`),
  ]);
  const found = new Map<string, { id: string; full_name: string; admission_no: string | null }>();
  for (const row of [...(readData(byNumber) ?? []), ...(readData(byName) ?? [])]) found.set(row.id, row);
  const all = [...found.values()].sort((a, b) => a.full_name.localeCompare(b.full_name, "en", { sensitivity: "base" }));
  const shown = all.slice(0, SEARCH_LIMIT);
  const places = await placesOf(
    actor,
    shown.map((c) => c.id),
    today,
  );
  return {
    children: shown.map((c) => ({ id: c.id, name: c.full_name, admissionNo: c.admission_no, place: places.get(c.id)! })),
    more: all.length > SEARCH_LIMIT,
  };
}

/**
 * Children on the register whose name sounds like `q`, every word of it,
 * however it is written: the speech service may spell a name it heard
 * another way ("Kabeer" for Kabir; lib/speech/heard-names.ts). In name order,
 * with where each is today. Rahat searches this way as well as by the
 * letters (#1536); the Students page does not. A name with letters the
 * smoothing cannot read, or an admission number, finds nobody here. At most
 * SEARCH_LIMIT; `more` says there were others.
 */
export async function searchChildrenBySound(
  actor: Reader,
  q: string,
  today: string,
): Promise<{ children: ChildWithPlace[]; more: boolean }> {
  const said = soundWords(q);
  if (said === null) return { children: [], more: false };
  const { supabase, schoolId } = actor;
  let query = supabase.from("students").select("id, full_name, admission_no").eq("school_id", schoolId).is("archived_at", null);
  // One pattern a word, so the database sends only names that may sound so; the smoothing then decides.
  for (const key of said) query = query.regexIMatch("full_name", soundPattern(key));
  const rows = readData(await query.order("full_name", { ascending: true }).order("id", { ascending: true }).limit(PAGE_SIZE)) ?? [];
  const all = rows.filter((r) => soundsLike(q, r.full_name)).sort((a, b) => a.full_name.localeCompare(b.full_name, "en", { sensitivity: "base" }));
  const shown = all.slice(0, SEARCH_LIMIT);
  const places = await placesOf(
    actor,
    shown.map((c) => c.id),
    today,
  );
  return {
    children: shown.map((c) => ({ id: c.id, name: c.full_name, admissionNo: c.admission_no, place: places.get(c.id)! })),
    more: all.length > SEARCH_LIMIT || rows.length >= PAGE_SIZE,
  };
}

/**
 * These children, where each is today, keyed by id: the person's Recent
 * (lib/habits/recent.ts). A child no longer on the register (archived), or
 * not one the person can read, is simply not in the answer.
 */
export async function readChildrenByIds(
  actor: StaffActor,
  ids: readonly string[],
  today: string,
): Promise<Map<string, ChildWithPlace>> {
  if (ids.length === 0) return new Map();
  const { supabase, schoolId } = actor;
  const rows =
    readData(
      await supabase
        .from("students")
        .select("id, full_name, admission_no")
        .eq("school_id", schoolId)
        .is("archived_at", null)
        .in("id", [...ids]),
    ) ?? [];
  const places = await placesOf(
    actor,
    rows.map((c) => c.id),
    today,
  );
  return new Map(
    rows.map((c) => [c.id, { id: c.id, name: c.full_name, admissionNo: c.admission_no, place: places.get(c.id)! }]),
  );
}

/**
 * The children on the register in no Section of this session today (those
 * who have left, and any not placed yet), in name order, OTHERS_PAGE of them
 * from `from`, with where each is.
 */
export async function readOthers(
  actor: StaffActor,
  placedIds: ReadonlySet<string>,
  from: number,
  today: string,
): Promise<{ total: number; from: number; children: ChildWithPlace[] }> {
  const register = await fetchRegisterRows(actor.supabase, actor.schoolId);
  const others = register.filter((r) => !placedIds.has(r.id));
  const start = Math.min(Math.max(0, from), Math.max(0, others.length - 1));
  const shown = others.slice(start, start + OTHERS_PAGE);
  const places = await placesOf(
    actor,
    shown.map((c) => c.id),
    today,
  );
  return {
    total: others.length,
    from: start,
    children: shown.map((c) => ({ id: c.id, name: c.full_name, admissionNo: c.admission_no, place: places.get(c.id)! })),
  };
}

/** By Section, the children this person admits and those whose family has not confirmed (families_not_confirmed(), 20261222185000). */
export async function readNotConfirmed(actor: Reader): Promise<NotConfirmedRow[]> {
  return readData(await actor.supabase.rpc("families_not_confirmed", { p_school: actor.schoolId })) ?? [];
}

/** The first day of the school's earliest session, for sessionBegun() (./confirmation.ts). */
export async function readEarliestStart(actor: Reader): Promise<string | null> {
  const row = readData(
    await actor.supabase.from("academic_sessions").select("starts_on").eq("school_id", actor.schoolId).order("starts_on", { ascending: true }).limit(1).maybeSingle(),
  );
  return row?.starts_on ?? null;
}

/** These children's names, in name order, a few at a time (#442). */
export async function readNames(actor: Reader, ids: readonly string[]): Promise<{ id: string; name: string }[]> {
  const chunks: string[][] = [];
  for (let i = 0; i < ids.length; i += IDS_PER_READ) chunks.push(ids.slice(i, i + IDS_PER_READ));
  const reads = await Promise.all(
    chunks.map((chunk) => actor.supabase.from("students").select("id, full_name").eq("school_id", actor.schoolId).in("id", chunk)),
  );
  return reads
    .flatMap((r) => readData(r) ?? [])
    .map((c) => ({ id: c.id, name: c.full_name }))
    .sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }));
}
