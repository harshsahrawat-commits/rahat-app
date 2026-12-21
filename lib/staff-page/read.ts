/**
 * A staff member's page (the memory page plan, task P2; Harsh's decision 4 of
 * 14 December 2026, which replaces audit F-089's "the person and those above
 * them"): every employee of the school opens it.
 *
 * Part A is her work in the school's records today: her post title, the
 * Section she is Class teacher of, the subjects she teaches with their
 * Sections, her other responsibilities, her departments, and how many
 * substitutions she has taken this session. These are the same lines her home
 * page's "Your responsibilities" shows (responsibilityLines), read from the
 * same rows, so the two never disagree. Every member of the school's staff may
 * read those rows already (is_school_staff() on teaching_assignments,
 * responsibility_assignments, department_members and substitutions).
 *
 * Part B is what Rahat has learned about how she works: her open lines in
 * staff_patterns (migration 20261214040000), which every member of the
 * school's staff may read and only she deletes, found each night from her work
 * records (lib/staff-page/learned.ts) and worded here by fixed words
 * (lib/staff-page/learned-words.ts), with the names of the teaching groups and
 * Sections they are about. The records behind a line are never read here; its
 * proof is worded from its counts and dates.
 *
 * Her leave taken this session comes through staff_on_leave(), the database
 * function every member of staff may call (the Leave page's "Also away"): it
 * answers approved leave as names, dates and half days only, never a reason or
 * a kind, so the page can say how many days and when, and nothing of why.
 *
 * Never read here: her pay (payslips, pay_batches), her leave rows and their
 * reasons (staff_leaves, staff_absences), her phone, email or any home address.
 *
 * Server-only. A failed read throws (readData).
 */

import "server-only";
import { cache } from "react";
import { readResponsibilityKinds } from "@/app/[school]/admin/staff/read";
import { readStaffWork } from "@/app/[school]/admin/staff/work-read";
import { responsibilityLines, roleInSchool, type DepartmentPlace, type ResponsibilityLine } from "@/app/[school]/my-responsibilities";
import { addDays } from "@/lib/calendar/days";
import { headshipOn } from "@/lib/school/departments";
import type { createClient } from "@/lib/supabase/server";
import { readCount, readData } from "@/lib/supabase/read-guard";
import { readGroupLabels } from "@/app/[school]/cover/read";
import { sectionLabel } from "@/lib/school/labels";
import { showsPartB } from "./learned";
import { learnedLineWords, type StoredLine } from "./learned-words";
import { staffListRows, type StaffListRow, type StaffListSource } from "./list";
import { STAFF_PAGE_WORDS } from "./words";

type ServerSupabase = Awaited<ReturnType<typeof createClient>>;

/** A line Rahat learned about how she works, with its proof in words (Part B). */
export type LearnedLine = { id: string; text: string; proof: string };

export type StaffPage = {
  staffId: string;
  name: string;
  /** The day after her last day has passed she is a former member of staff; the page still opens. */
  leftOn: string | null;
  partA: {
    held: ResponsibilityLine[];
    /** Substitutions she took this session up to yesterday, taught or supervised, not counting any cancelled. */
    substitutions: { count: number; latestOn: string | null };
    /** Approved leave this session up to today, in school days, and the latest leave's own dates. Never its reason or kind. */
    leave: { days: number; latestFrom: string | null; latestTo: string | null };
  };
  partB: { lines: LearnedLine[] };
};

/**
 * Her page, or null when nobody of that id is on this school's staff. Cached
 * for one request, so the page's title and the page share one set of reads.
 */
export const readStaffPage = cache(readStaffPageOnce);

async function readStaffPageOnce(supabase: ServerSupabase, schoolId: string, staffId: string, today: string): Promise<StaffPage | null> {
  const person = readData(
    await supabase
      .from("staff")
      .select("id, full_name, left_on, staff_designations(name), staff_kinds(name)")
      .eq("id", staffId)
      .eq("school_id", schoolId)
      .maybeSingle(),
  );
  if (!person) return null;

  const [kinds, departments, schoolRow] = await Promise.all([
    readResponsibilityKinds(supabase, schoolId),
    supabase
      .from("department_members")
      .select("id, valid_to, is_head, head_from, head_to, departments(name, is_on, sort_order), department_member_jobs(department_jobs(name, retired_at))")
      .eq("school_id", schoolId)
      .eq("staff_id", staffId)
      .lte("valid_from", today)
      .or(`valid_to.is.null,valid_to.gte.${today}`),
    supabase.from("schools").select("current_session_id").eq("id", schoolId).maybeSingle(),
  ]);
  const work = (await readStaffWork(supabase, schoolId, new Map(kinds.map((k) => [k.code, k.label] as const)), staffId)).get(staffId) ?? {
    teaching: [],
    duties: [],
  };
  const places: DepartmentPlace[] = (readData(departments) ?? []).flatMap((m) =>
    m.departments?.is_on
      ? [
          {
            id: m.id,
            department: m.departments.name,
            isHead: headshipOn({ to: m.valid_to, isHead: m.is_head, headFrom: m.head_from, headTo: m.head_to }, today) === "now",
            order: m.departments.sort_order,
            jobs: m.department_member_jobs.flatMap((h) => (h.department_jobs && h.department_jobs.retired_at === null ? [h.department_jobs.name] : [])),
          },
        ]
      : [],
  );
  const role = roleInSchool({ designation: person.staff_designations?.name ?? null, kind: person.staff_kinds?.name ?? null });
  const held = responsibilityLines(work, STAFF_PAGE_WORDS.lines, new Map(kinds.map((k, i) => [k.code, i] as const)), today, role, places);

  return {
    staffId: person.id,
    name: person.full_name ?? "",
    leftOn: person.left_on,
    partA: { held, ...(await readThisSession(supabase, schoolId, staffId, today, readData(schoolRow)?.current_session_id ?? null)) },
    partB: { lines: showsPartB(person.left_on, today) ? await readLearnedLines(supabase, schoolId, staffId) : [] },
  };
}

/** The fixed order of Part B's kinds on the page. */
const KIND_ORDER = ["usual_substitution", "register_time", "parent_replies"];

/** Her open Part B lines in words; a line whose names can't be read is left out rather than shown half-worded. */
async function readLearnedLines(supabase: ServerSupabase, schoolId: string, staffId: string): Promise<LearnedLine[]> {
  // The row rule hands every member of the school's staff her open lines only (not ended, not deleted).
  const rows = (readData(
    await supabase.from("staff_patterns").select("id, kind, facts, found_on").eq("school_id", schoolId).eq("staff_id", staffId).order("found_on").order("id"),
  ) ?? []) as (StoredLine & { found_on: string })[];
  if (rows.length === 0) return [];
  const idsOf = (kind: string, field: string) =>
    [...new Set(rows.filter((r) => r.kind === kind).flatMap((r) => {
      const v = (r.facts as Record<string, unknown> | null)?.[field];
      return typeof v === "string" ? [v] : [];
    }))];
  const groupIds = idsOf("usual_substitution", "groupId");
  const sectionIds = idsOf("register_time", "sectionId");
  const [groups, sections] = await Promise.all([
    groupIds.length > 0 ? readGroupLabels(supabase, schoolId, groupIds).then((r) => r.labels) : new Map<string, string>(),
    readSectionNames(supabase, schoolId, sectionIds),
  ]);
  return [...rows]
    .sort((a, b) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind))
    .flatMap((r) => {
      const words = learnedLineWords(r, { groups, sections });
      return words ? [{ id: r.id, ...words }] : [];
    });
}

/** Sections' labels ("8-B") by id. */
async function readSectionNames(supabase: ServerSupabase, schoolId: string, ids: string[]): Promise<Map<string, string>> {
  if (ids.length === 0) return new Map();
  const sectionRows = readData(await supabase.from("sections").select("id, name, class_level_id").eq("school_id", schoolId).in("id", ids)) ?? [];
  const classIds = [...new Set(sectionRows.map((r) => r.class_level_id))];
  const classRows = classIds.length > 0 ? (readData(await supabase.from("class_levels").select("id, name, short_name").eq("school_id", schoolId).in("id", classIds)) ?? []) : [];
  const classes = new Map(classRows.map((c) => [c.id, c] as const));
  return new Map(
    sectionRows.flatMap((r) => {
      const klass = classes.get(r.class_level_id);
      return klass ? [[r.id, sectionLabel({ name: klass.name, shortName: klass.short_name }, r.name)] as const] : [];
    }),
  );
}

const NONE = { substitutions: { count: 0, latestOn: null }, leave: { days: 0, latestFrom: null, latestTo: null } };

/** Her substitutions and her leave this session, both counted inside the school's current session. */
async function readThisSession(
  supabase: ServerSupabase,
  schoolId: string,
  staffId: string,
  today: string,
  sessionId: string | null,
): Promise<Pick<StaffPage["partA"], "substitutions" | "leave">> {
  if (!sessionId) return NONE;
  const session = readData(
    await supabase.from("academic_sessions").select("starts_on, ends_on").eq("id", sessionId).eq("school_id", schoolId).maybeSingle(),
  );
  if (!session) return NONE;
  const [substitutions, leave] = await Promise.all([
    readSubstitutions(supabase, schoolId, staffId, today, session),
    readLeaveTaken(supabase, schoolId, staffId, today, session),
  ]);
  return { substitutions, leave };
}

type Session = { starts_on: string; ends_on: string };

/** How many lessons she took for an absent colleague this session, up to yesterday, and the latest day. */
async function readSubstitutions(
  supabase: ServerSupabase,
  schoolId: string,
  staffId: string,
  today: string,
  session: Session,
): Promise<{ count: number; latestOn: string | null }> {  // Taken: up to yesterday, so a lesson later today is not counted before it is taught.
  const yesterday = new Date(Date.parse(`${today}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
  const until = session.ends_on < yesterday ? session.ends_on : yesterday;
  if (until < session.starts_on) return { count: 0, latestOn: null };
  // One read gives the count and the latest day, so the two always agree; the
  // database counts, so a busy year never meets the 1,000-row cap of one read.
  const latest = await supabase
    .from("substitutions")
    .select("on_date", { count: "exact" })
    .eq("school_id", schoolId)
    .eq("staff_id", staffId)
    .is("cancelled_at", null)
    .gte("on_date", session.starts_on)
    .lte("on_date", until)
    .order("on_date", { ascending: false })
    .limit(1);
  const count = readCount(latest);
  const rows = readData(latest) ?? [];
  return { count, latestOn: rows[0]?.on_date ?? null };
}

/** staff_on_leave() answers at most 63 days at a time (p_to - p_from <= 62). */
const WINDOW_DAYS = 62;

/**
 * Her approved leave this session, from its first day to today, counted in
 * school days (a half day is half, a day the school is closed is none), whatever
 * the kind of leave: the page knows no kind, so a leave the Leave page counts in
 * every day (Maternity leave, say) reads here in school days, as the line says.
 * It asks leave_days() for 'open_days', so a holiday inside a leave, which the
 * Leave page counts while the school says so (20261221160000), is none here.
 * Read through staff_on_leave(), window by window. A leave that crosses a
 * window's edge comes back from both, so each row is kept only from the window
 * that holds the first day of it this session; two leaves on one day (a half
 * day and a sick afternoon) are two rows and both count.
 */
async function readLeaveTaken(
  supabase: ServerSupabase,
  schoolId: string,
  staffId: string,
  today: string,
  session: Session,
): Promise<StaffPage["partA"]["leave"]> {
  const until = session.ends_on < today ? session.ends_on : today;
  if (until < session.starts_on) return NONE.leave;
  const windows: { from: string; to: string }[] = [];
  for (let from = session.starts_on; from <= until; from = addDays(from, WINDOW_DAYS + 1)) {
    const end = addDays(from, WINDOW_DAYS);
    windows.push({ from, to: end < until ? end : until });
  }
  const answered = await Promise.all(
    windows.map(async (w) => ({
      w,
      rows: readData(await supabase.rpc("staff_on_leave", { p_school: schoolId, p_from: w.from, p_to: w.to })) ?? [],
    })),
  );
  const leaves: { startsOn: string; endsOn: string; from: string; to: string; half: boolean }[] = [];
  for (const { w, rows } of answered) {
    for (const row of rows) {
      if (row.staff_id !== staffId) continue;
      // Only the days inside this session and up to today count as taken.
      const from = row.starts_on < session.starts_on ? session.starts_on : row.starts_on;
      const to = row.ends_on > until ? until : row.ends_on;
      if (from > to || from < w.from || from > w.to) continue;
      leaves.push({ startsOn: row.starts_on, endsOn: row.ends_on, from, to, half: row.half });
    }
  }
  const counted = await Promise.all(
    leaves.map(async (l) => ({
      ...l,
      days: Number(
        readData(await supabase.rpc("leave_days", { p_school: schoolId, p_counts: "open_days", p_from: l.from, p_to: l.to, p_half: l.half ? "first" : null })) ?? 0,
      ),
    })),
  );
  // A leave only on days the school was closed counts none, and is not "the latest".
  const taken = counted.filter((l) => l.days > 0);
  if (taken.length === 0) return NONE.leave;
  // The latest leave keeps its own dates, so one still running reads to its last day.
  const latest = taken.reduce((a, b) => (b.from > a.from ? b : a));
  return { days: taken.reduce((a, b) => a + b.days, 0), latestFrom: latest.startsOn, latestTo: latest.endsOn };
}

/** The Staff list (lib/staff-page/list.ts): the school's staff today, by name. A failed read is an error, not an empty list. */
export async function readStaffList(supabase: ServerSupabase, schoolId: string, today: string): Promise<StaffListRow[]> {
  const rows = readData(
    await supabase.from("staff").select("id, full_name, left_on, staff_designations(name)").eq("school_id", schoolId),
  ) as StaffListSource[] | null;
  return staffListRows(rows ?? [], today);
}
