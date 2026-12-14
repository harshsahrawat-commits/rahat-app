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
 * Part B is what Rahat has learned about how she works. Its lines come with the
 * plan's DB3 (a table every employee reads and only she deletes from); until
 * then the page keeps its place and holds none.
 *
 * Never read here: her pay (payslips, pay_batches), her leave and its reasons
 * (staff_leaves, staff_absences), her phone, email or any home address. Her
 * leave taken comes later through a database function that returns days only.
 *
 * Server-only. A failed read throws (readData).
 */

import "server-only";
import { cache } from "react";
import { readResponsibilityKinds } from "@/app/[school]/admin/staff/read";
import { readStaffWork } from "@/app/[school]/admin/staff/work-read";
import { responsibilityLines, roleInSchool, type DepartmentPlace, type ResponsibilityLine } from "@/app/[school]/my-responsibilities";
import { headshipOn } from "@/lib/school/departments";
import type { createClient } from "@/lib/supabase/server";
import { readCount, readData } from "@/lib/supabase/read-guard";
import { STAFF_PAGE_WORDS } from "./words";

type ServerSupabase = Awaited<ReturnType<typeof createClient>>;

/** A line Rahat learned about how she works, with its proof (Part B; built with the plan's DB3). */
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
    partA: { held, substitutions: await readSubstitutionsThisSession(supabase, schoolId, staffId, today, readData(schoolRow)?.current_session_id ?? null) },
    partB: { lines: [] },
  };
}

/** How many lessons she took for an absent colleague this session, up to yesterday, and the latest day. */
async function readSubstitutionsThisSession(
  supabase: ServerSupabase,
  schoolId: string,
  staffId: string,
  today: string,
  sessionId: string | null,
): Promise<{ count: number; latestOn: string | null }> {
  if (!sessionId) return { count: 0, latestOn: null };
  const session = readData(
    await supabase.from("academic_sessions").select("starts_on, ends_on").eq("id", sessionId).eq("school_id", schoolId).maybeSingle(),
  );
  if (!session) return { count: 0, latestOn: null };
  // Taken: up to yesterday, so a lesson later today is not counted before it is taught.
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
