/**
 * The reads behind School set-up › Departments (docs/departments.md): the
 * school's work departments with who is in each, their heads and named
 * jobs, the staff who can be put in one, and the subject departments that
 * fill themselves (subject_department_staff()). Read with the admin's own
 * client, which row-level security lets read every department of the
 * school. A failed read throws (readData), so the page shows its error and
 * never a department that looks empty.
 *
 * Since D5 a place in Finance, Medical, Transport or Library carries that department's
 * access unless the admin unticked it (department_members.carries_access), and
 * an ability the admin took away on the Staff page still wins over it, so the
 * page reads both to say what each member's place lets them see. Transport's
 * and Library's wait for a school that uses Rahat's transport (transport_on())
 * or library (library_on()): everywhere else there are no buses or books to
 * see, and the department only gets its messages (docs/transport.md,
 * docs/library.md).
 */

import {
  DEPARTMENT_ACCESS_CODES,
  departmentAccess,
  firstEmptyDay,
  headDays,
  headshipOn,
  isOperationsDepartment,
  jobHoldersOn,
  OFFICE_KEY,
  subjectDepartments,
  type DepartmentAccessCode,
  type HeldJob,
  type OperationsPlace,
} from "@/lib/school/departments";
import type { createClient } from "@/lib/supabase/server";
import { isBusKind } from "@/lib/school/bus-kinds";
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
  /** A driver or a marshal: they sign in to their own bus only, so never to the department's work. */
  ownBus?: true;
  /** The department's named jobs they hold, in use only. */
  jobs: { id: string; name: string }[];
  /** The place carries the department's access (D5): false once the admin unticked it for them. */
  carriesAccess: boolean;
  /**
   * The department's access is taken away from them for the whole school on
   * the Staff page today (staff_abilities, given false), which wins over
   * what the department gives. Always false in a department that carries
   * no access.
   */
  accessTaken: boolean;
};

export type DepartmentJobView = {
  id: string;
  name: string;
  /** One Rahat ships ("Payslips"): kept in use, because Rahat sends its work to whoever holds it. */
  rahat: boolean;
  /** Who holds it today, by name: a holder whose place has ended, or not yet begun, is left out (jobHoldersOn). */
  holders: string[];
};

export type DepartmentView = {
  id: string;
  name: string;
  purpose: string | null;
  builtInKey: string | null;
  isOn: boolean;
  /** While off: the department that takes its work (office: it is the Office); null means the Office. */
  workGoesTo: { id: string; name: string; office: boolean } | null;
  /** Places that hold today or later, the earliest first. */
  members: DepartmentMemberView[];
  /** Places that ended before today, the latest first. */
  earlier: DepartmentMemberView[];
  /** Named jobs in use. */
  jobs: DepartmentJobView[];
  /** The first day from today with nobody in it; null when covered for good (as the database reads it). */
  firstEmptyDay: string | null;
  /** The access being in it carries for its members (departmentAccess): Finance salaries, Medical health information, Transport the buses with every child's stop, Library its books, the Office admitting children; null for every other. */
  access: DepartmentAccessCode | null;
  /**
   * That access starts only once the school uses Rahat's transport
   * (transport_on()) or library (library_on()): Transport's or Library's, at
   * a school that does not yet. The page
   * says so and keeps the box, so the admin can untick it before the day.
   */
  accessWaits: boolean;
};

/**
 * A member of staff who can be put in a department: still at the school
 * today, with the department access the Staff page took away from them
 * (staff_abilities, given false), which a place would not give back; their
 * role (staff.role) and their places in the Office, Finance, HR and IT, ended
 * ones included, which
 * decide the ones of those four they can be put in (keptOutByKind(),
 * otherOperationsPlace()).
 */
export type StaffChoice = { id: string; name: string; signsIn: boolean; ownBus?: true; takenAway: DepartmentAccessCode[]; role: string | null; operations: OperationsPlace[] };

/** A subject department: whoever teaches the subject today, and its heads (who may teach none of it); a subject may have more than one. */
export type SubjectDepartmentView = { subjectId: string; subject: string; members: string[]; heads: string[] };

export type DepartmentsPage = {
  departments: DepartmentView[];
  staff: StaffChoice[];
  subjects: SubjectDepartmentView[];
};

const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name);

/** Everything the page shows, for one school, today. */
export async function readDepartmentsPage(supabase: ServerSupabase, schoolId: string, today: string): Promise<DepartmentsPage> {
  const [departmentsRes, membersRes, jobsRes, heldRes, staffRes, kindsRes, subjectsRes, subjectStaffRes, takenRes, transportRes, libraryRes] = await Promise.all([
    supabase
      .from("departments")
      .select("id, built_in_key, name, purpose, is_on, work_goes_to, sort_order")
      .eq("school_id", schoolId)
      .order("sort_order")
      .order("name"),
    supabase
      .from("department_members")
      .select("id, department_id, staff_id, valid_from, valid_to, is_head, head_from, head_to, carries_access")
      .eq("school_id", schoolId),
    supabase.from("department_jobs").select("id, department_id, built_in_key, name, retired_at").eq("school_id", schoolId),
    supabase.from("department_member_jobs").select("member_id, job_id").eq("school_id", schoolId),
    supabase.from("staff").select("id, full_name, email, role, kind_id, joined_on, left_on").eq("school_id", schoolId),
    supabase.from("staff_kinds").select("id, no_sign_in, built_in_key").eq("school_id", schoolId),
    supabase.from("subjects").select("id, name").eq("school_id", schoolId),
    supabase.rpc("subject_department_staff", { s: schoolId }),
    // Abilities taken away for the whole school that a department would otherwise give, in force today: the
    // access rule reads them first (has_ability()), so they win over a place in Finance, Medical, Transport or Library. Not
    // "admit children": everyone in the Office does, whatever was taken away (migration 20261226120000).
    supabase
      .from("staff_abilities")
      .select("staff_id, code")
      .eq("school_id", schoolId)
      .eq("given", false)
      .eq("scope", "school")
      .in("code", [...DEPARTMENT_ACCESS_CODES])
      .lte("valid_from", today)
      .or(`valid_to.is.null,valid_to.gte.${today}`),
    supabase.rpc("transport_on", { s: schoolId }),
    supabase.rpc("library_on", { s: schoolId }),
  ]);

  const kinds = readData(kindsRes) ?? [];
  const noSignIn = new Set(kinds.filter((k) => k.no_sign_in).map((k) => k.id));
  const onABus = new Set(kinds.filter((k) => isBusKind(k.built_in_key)).map((k) => k.id));
  const people = new Map(
    (readData(staffRes) ?? []).map((s) => [
      s.id,
      {
        name: s.full_name || s.email || "",
        role: s.role,
        joinedOn: s.joined_on,
        leftOn: s.left_on,
        signsIn: s.kind_id !== null && !noSignIn.has(s.kind_id),
        ...(s.kind_id !== null && onABus.has(s.kind_id) ? { ownBus: true as const } : {}),
      },
    ]),
  );

  const takenRows = readData(takenRes) ?? [];
  const taken = new Set(takenRows.map((a) => `${a.staff_id}:${a.code}`));
  const takenFrom = new Map<string, DepartmentAccessCode[]>();
  for (const a of takenRows) {
    const code = a.code as DepartmentAccessCode;
    const codes = takenFrom.get(a.staff_id) ?? [];
    if (!codes.includes(code)) takenFrom.set(a.staff_id, [...codes, code]);
  }
  const departmentRows = readData(departmentsRes) ?? [];
  const usesTransport = readData(transportRes) === true;
  const usesLibrary = readData(libraryRes) === true;
  const accessOf = new Map(departmentRows.map((d) => [d.id, departmentAccess(d.built_in_key)] as const));

  const jobs = (readData(jobsRes) ?? []).filter((j) => j.retired_at === null);
  const jobName = new Map(jobs.map((j) => [j.id, j.name] as const));
  const jobsOfMember = new Map<string, { id: string; name: string }[]>();
  const memberRows = readData(membersRes) ?? [];
  const placeOf = new Map(memberRows.map((m) => [m.id, m] as const));
  const held: HeldJob[] = [];
  for (const h of readData(heldRes) ?? []) {
    const name = jobName.get(h.job_id);
    const place = placeOf.get(h.member_id);
    if (name === undefined || place === undefined) continue;
    jobsOfMember.set(h.member_id, [...(jobsOfMember.get(h.member_id) ?? []), { id: h.job_id, name }]);
    const person = people.get(place.staff_id);
    held.push({
      jobId: h.job_id,
      name: person?.name ?? "",
      place: { from: place.valid_from, to: place.valid_to, joinedOn: person?.joinedOn ?? null, leftOn: person?.leftOn ?? null },
    });
  }
  const holdersOfJob = jobHoldersOn(held, today);

  const membersOf = new Map<string, DepartmentMemberView[]>();
  for (const m of memberRows) {
    const person = people.get(m.staff_id);
    const headship = { to: m.valid_to, isHead: m.is_head, headFrom: m.head_from, headTo: m.head_to };
    const access = accessOf.get(m.department_id) ?? null;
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
      ...(person?.ownBus ? { ownBus: true as const } : {}),
      jobs: (jobsOfMember.get(m.id) ?? []).sort(byName),
      carriesAccess: m.carries_access,
      accessTaken: access !== null && taken.has(`${m.staff_id}:${access}`),
    };
    membersOf.set(m.department_id, [...(membersOf.get(m.department_id) ?? []), view]);
  }

  const rows = departmentRows;
  const nameOf = new Map(rows.map((d) => [d.id, d.name] as const));
  const officeId = rows.find((d) => d.built_in_key === OFFICE_KEY)?.id ?? null;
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
      workGoesTo: d.work_goes_to ? { id: d.work_goes_to, name: nameOf.get(d.work_goes_to) ?? "", office: d.work_goes_to === officeId } : null,
      members,
      earlier,
      jobs: jobs
        .filter((j) => j.department_id === d.id)
        .map((j) => ({ id: j.id, name: j.name, rahat: j.built_in_key !== null, holders: holdersOfJob.get(j.id) ?? [] }))
        .sort((a, b) => Number(b.rahat) - Number(a.rahat) || a.name.localeCompare(b.name)),
      firstEmptyDay: firstEmptyDay(all, today),
      access: accessOf.get(d.id) ?? null,
      accessWaits: (accessOf.get(d.id) === "transport.manage" && !usesTransport) || (accessOf.get(d.id) === "library.manage" && !usesLibrary),
    };
  });

  // Places in the Office, Finance, HR and IT: a person is in only one of the four. Ended ones too, since someone may be
  // put in a department from an earlier day, which the database asks about (department_members_guard()).
  const operationsOf = new Map<string, OperationsPlace[]>();
  for (const d of departments) {
    if (!isOperationsDepartment(d.builtInKey)) continue;
    for (const m of [...d.members, ...d.earlier].sort((a, b) => a.from.localeCompare(b.from))) operationsOf.set(m.staffId, [...(operationsOf.get(m.staffId) ?? []), { departmentId: d.id, name: d.name, key: d.builtInKey!, from: m.from, to: m.to }]);
  }
  const staff = [...people.entries()]
    .filter(([, p]) => p.leftOn === null || p.leftOn >= today)
    .map(([id, p]) => ({ id, name: p.name, signsIn: p.signsIn, ...(p.ownBus ? { ownBus: true as const } : {}), takenAway: takenFrom.get(id) ?? [], role: p.role, operations: operationsOf.get(id) ?? [] }))
    .sort(byName);

  const subjectName = new Map((readData(subjectsRes) ?? []).map((s) => [s.id, s.name] as const));
  const bySubject = subjectDepartments(
    (readData(subjectStaffRes) ?? []).map((r) => ({ subjectId: r.subject_id, name: people.get(r.staff_id)?.name ?? "", isHead: r.is_head })),
  );
  const subjects = [...bySubject.entries()]
    .map(([subjectId, e]) => ({ subjectId, subject: subjectName.get(subjectId) ?? "", members: e.members, heads: e.heads }))
    .sort((a, b) => a.subject.localeCompare(b.subject));

  return { departments, staff, subjects };
}
