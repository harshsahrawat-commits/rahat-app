/**
 * The reads behind School set-up › Departments (docs/departments.md): the
 * school's work departments with who is in each, their heads and named
 * jobs, the staff who can be put in one, and the subject departments that
 * fill themselves (subject_department_staff()). Read with the admin's own
 * client, which row-level security lets read every department of the
 * school. A failed read throws (readData), so the page shows its error and
 * never a department that looks empty.
 */

import { firstEmptyDay, headDays, headshipOn } from "@/lib/school/departments";
import type { createClient } from "@/lib/supabase/server";
import { readData } from "@/lib/supabase/read-guard";

type ServerSupabase = Awaited<ReturnType<typeof createClient>>;

/** A place in a department, with what the page says about the person. */
export type DepartmentMemberView = {
  id: string;
  staffId: string;
  name: string;
  from: string;
  to: string | null;
  /** Their days as the department's head (20261121120000), within the place; null when they hold none. */
  head: { from: string; to: string | null } | null;
  /** Head today. */
  isHead: boolean;
  /** The person's joining day and last day at the school, which bound when they count. */
  joinedOn: string | null;
  leftOn: string | null;
  /** On a kind of account that signs in. */
  signsIn: boolean;
  /** The department's named jobs they hold, in use only. */
  jobs: { id: string; name: string }[];
};

export type DepartmentJobView = {
  id: string;
  name: string;
  /** One Rahat ships ("Payslips"): kept in use, because Rahat sends its work to whoever holds it. */
  rahat: boolean;
  /** Who holds it now, by name. */
  holders: string[];
};

export type DepartmentView = {
  id: string;
  name: string;
  purpose: string | null;
  builtInKey: string | null;
  isOn: boolean;
  /** While off: the department that takes its work; null means the Office. */
  workGoesTo: { id: string; name: string } | null;
  /** Places that hold today or later, the earliest first. */
  members: DepartmentMemberView[];
  /** Places that ended before today, the latest first. */
  earlier: DepartmentMemberView[];
  /** Named jobs in use. */
  jobs: DepartmentJobView[];
  /** The first day from today with nobody in it; null when covered for good (as the database reads it). */
  firstEmptyDay: string | null;
};

/** A member of staff who can be put in a department: still at the school today. */
export type StaffChoice = { id: string; name: string; signsIn: boolean };

/** A subject department: whoever teaches the subject today, and its head (who may teach none of it). */
export type SubjectDepartmentView = { subjectId: string; subject: string; members: string[]; head: string | null };

export type DepartmentsPage = {
  departments: DepartmentView[];
  staff: StaffChoice[];
  subjects: SubjectDepartmentView[];
};

const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name);

/** Everything the page shows, for one school, today. */
export async function readDepartmentsPage(supabase: ServerSupabase, schoolId: string, today: string): Promise<DepartmentsPage> {
  const [departmentsRes, membersRes, jobsRes, heldRes, staffRes, kindsRes, subjectsRes, subjectStaffRes] = await Promise.all([
    supabase
      .from("departments")
      .select("id, built_in_key, name, purpose, is_on, work_goes_to, sort_order")
      .eq("school_id", schoolId)
      .order("sort_order")
      .order("name"),
    supabase
      .from("department_members")
      .select("id, department_id, staff_id, valid_from, valid_to, is_head, head_from, head_to")
      .eq("school_id", schoolId),
    supabase.from("department_jobs").select("id, department_id, built_in_key, name, retired_at").eq("school_id", schoolId),
    supabase.from("department_member_jobs").select("member_id, job_id").eq("school_id", schoolId),
    supabase.from("staff").select("id, full_name, email, kind_id, joined_on, left_on").eq("school_id", schoolId),
    supabase.from("staff_kinds").select("id, no_sign_in").eq("school_id", schoolId),
    supabase.from("subjects").select("id, name").eq("school_id", schoolId),
    supabase.rpc("subject_department_staff", { s: schoolId }),
  ]);

  const noSignIn = new Set((readData(kindsRes) ?? []).filter((k) => k.no_sign_in).map((k) => k.id));
  const people = new Map(
    (readData(staffRes) ?? []).map((s) => [
      s.id,
      {
        name: s.full_name || s.email || "",
        joinedOn: s.joined_on,
        leftOn: s.left_on,
        signsIn: s.kind_id !== null && !noSignIn.has(s.kind_id),
      },
    ]),
  );

  const jobs = (readData(jobsRes) ?? []).filter((j) => j.retired_at === null);
  const jobName = new Map(jobs.map((j) => [j.id, j.name] as const));
  const jobsOfMember = new Map<string, { id: string; name: string }[]>();
  const holdersOfJob = new Map<string, string[]>();
  const memberRows = readData(membersRes) ?? [];
  const memberName = new Map(memberRows.map((m) => [m.id, people.get(m.staff_id)?.name ?? ""] as const));
  for (const h of readData(heldRes) ?? []) {
    const name = jobName.get(h.job_id);
    if (name === undefined) continue;
    jobsOfMember.set(h.member_id, [...(jobsOfMember.get(h.member_id) ?? []), { id: h.job_id, name }]);
    holdersOfJob.set(h.job_id, [...(holdersOfJob.get(h.job_id) ?? []), memberName.get(h.member_id) ?? ""]);
  }

  const membersOf = new Map<string, DepartmentMemberView[]>();
  for (const m of memberRows) {
    const person = people.get(m.staff_id);
    const headship = { to: m.valid_to, isHead: m.is_head, headFrom: m.head_from, headTo: m.head_to };
    const view: DepartmentMemberView = {
      id: m.id,
      staffId: m.staff_id,
      name: person?.name ?? "",
      from: m.valid_from,
      to: m.valid_to,
      head: headDays(headship),
      isHead: headshipOn(headship, today) === "now",
      joinedOn: person?.joinedOn ?? null,
      leftOn: person?.leftOn ?? null,
      signsIn: person?.signsIn ?? false,
      jobs: (jobsOfMember.get(m.id) ?? []).sort(byName),
    };
    membersOf.set(m.department_id, [...(membersOf.get(m.department_id) ?? []), view]);
  }

  const rows = readData(departmentsRes) ?? [];
  const nameOf = new Map(rows.map((d) => [d.id, d.name] as const));
  const departments = rows.map((d): DepartmentView => {
    const all = membersOf.get(d.id) ?? [];
    const members = all
      .filter((m) => m.to === null || m.to >= today)
      .sort((a, b) => a.from.localeCompare(b.from) || a.name.localeCompare(b.name));
    const earlier = all
      .filter((m) => m.to !== null && m.to < today)
      .sort((a, b) => (b.to ?? "").localeCompare(a.to ?? "") || a.name.localeCompare(b.name));
    return {
      id: d.id,
      name: d.name,
      purpose: d.purpose,
      builtInKey: d.built_in_key,
      isOn: d.is_on,
      workGoesTo: d.work_goes_to ? { id: d.work_goes_to, name: nameOf.get(d.work_goes_to) ?? "" } : null,
      members,
      earlier,
      jobs: jobs
        .filter((j) => j.department_id === d.id)
        .map((j) => ({ id: j.id, name: j.name, rahat: j.built_in_key !== null, holders: (holdersOfJob.get(j.id) ?? []).sort() }))
        .sort((a, b) => Number(b.rahat) - Number(a.rahat) || a.name.localeCompare(b.name)),
      firstEmptyDay: firstEmptyDay(all, today),
    };
  });

  const staff = [...people.entries()]
    .filter(([, p]) => p.leftOn === null || p.leftOn >= today)
    .map(([id, p]) => ({ id, name: p.name, signsIn: p.signsIn }))
    .sort(byName);

  const subjectName = new Map((readData(subjectsRes) ?? []).map((s) => [s.id, s.name] as const));
  const bySubject = new Map<string, { members: string[]; head: string | null }>();
  for (const r of readData(subjectStaffRes) ?? []) {
    const entry = bySubject.get(r.subject_id) ?? { members: [], head: null };
    const name = people.get(r.staff_id)?.name ?? "";
    if (r.is_head) entry.head = name;
    else entry.members.push(name);
    bySubject.set(r.subject_id, entry);
  }
  const subjects = [...bySubject.entries()]
    .map(([subjectId, e]) => ({ subjectId, subject: subjectName.get(subjectId) ?? "", members: e.members.sort(), head: e.head }))
    .sort((a, b) => a.subject.localeCompare(b.subject));

  return { departments, staff, subjects };
}
