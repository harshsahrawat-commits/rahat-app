"use server";

/**
 * School set-up › Departments (docs/departments.md, "The Departments page"):
 * the admin adds and renames departments, switches them on and off with
 * where their work goes, puts people in them with dates, names a head,
 * gives named jobs, and unticks a department's access for one person (D5).
 *
 * Every action re-checks who is asking (gateAdmin, which re-reads the user
 * with supabase.auth.getUser()) and writes through the admin's own Supabase
 * session, so row-level security and the rules of migration 20261120220000
 * still decide: only the admin writes; a switched-on department never has a
 * day with nobody in it; the Office is never switched off; a department is
 * switched off only by naming one that is on to take its work. Those
 * refusals come back as the database's hints and are put into words here.
 *
 * Nothing is deleted except a place put in by mistake (one that has not yet
 * held a past day) and a named job given by mistake: a department is
 * switched off, a place is ended on a date, a job of the school's own is
 * stopped. A read that fails answers "couldn't reach", never "no longer
 * there" (#142).
 */

import { revalidatePath } from "next/cache";
import { gateAdmin } from "@/app/[school]/admin/action-gate";
import { ADMIN_COPY } from "@/app/[school]/admin/copy";
import { departmentsCopy } from "@/app/[school]/admin/departments/copy";
import { todayInIndia } from "@/app/[school]/admin/subjects/logic";
import { recordEvent } from "@/lib/events";
import type { AdminActor } from "@/lib/school/admin-action";
import { dayInWords } from "@/lib/school/dates";
import { accessHasTick, DEPARTMENT_JOB_MAX, DEPARTMENT_NAME_MAX, DEPARTMENT_PURPOSE_MAX, departmentAccess, headshipOn, OFFICE_KEY } from "@/lib/school/departments";
import { isUuid } from "@/lib/school/sessions";
import { emptyDepartmentOf, setupErrorKind } from "@/lib/school/setup-errors";
import type { SetupField, SetupResult } from "@/lib/school/setup-result";
import { cleanName } from "@/lib/school/validate";
import { COULDNT_REACH } from "@/lib/supabase/access";

const copy = departmentsCopy();
const E = copy.errors;

type Refusal = { ok: false; error: string; field?: SetupField };

function failed(where: string, error: unknown): Refusal {
  console.error(`[setup-departments] ${where} failed:`, error);
  return { ok: false, error: ADMIN_COPY.refusals.tryAgain };
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** A real calendar day written as YYYY-MM-DD: 2026-02-30 is not one, though Date.parse would roll it into March. */
function isDate(value: unknown): value is string {
  if (typeof value !== "string" || !DATE.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

/** The day before a YYYY-MM-DD day. */
function dayBefore(day: string): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

/** The words for a day the database names, or null. */
function inWords(day: string | null): string | null {
  return day ? (dayInWords(day) ?? day) : null;
}

/**
 * The refusal a department write's error means, in words. The department
 * rules raise check_violation (23514) with a hint, so the hint is read
 * before "invalid" would turn them into a value the wrong way round.
 * `field` is where a date-shaped refusal belongs on the form that saved it.
 */
function writeRefusal(
  error: { code?: string; message?: string; hint?: string; details?: string },
  where: string,
  field?: SetupField,
): Refusal {
  const at = field ? { field } : {};
  switch (setupErrorKind(error)) {
    case "department_would_be_empty": {
      const { department, key, from } = emptyDepartmentOf(error);
      return {
        ok: false,
        error: key === OFFICE_KEY ? E.officeWouldBeEmpty(department, inWords(from)) : E.wouldBeEmpty(department, inWords(from)),
        ...at,
      };
    }
    case "department_needs_member": {
      const { department, from } = emptyDepartmentOf(error);
      return { ok: false, error: E.needsMember(department, inWords(from)) };
    }
    case "office_stays_on":
      // The database's refusal does not name it; the page checked first (below).
      return { ok: false, error: E.officeStaysOn(null) };
    case "department_work_goes_where":
      return { ok: false, error: E.workGoesWhere, field: "value" };
    case "department_takes_work":
      return { ok: false, error: E.takesWork };
    case "department_member_left":
      return { ok: false, error: E.memberLeft, field: "from" };
    case "department_member_twice":
      return { ok: false, error: E.memberTwice, field: "staff" };
    case "department_not_for_teacher":
      return { ok: false, error: E.notForTeacher, field: "staff" };
    case "department_not_for_admin":
      return { ok: false, error: E.notForAdmin, field: "staff" };
    case "department_one_of_operations": {
      const { department, key, from, to } = emptyDepartmentOf(error);
      return { ok: false, error: E.oneOfOperations(department, key, from, to), field: "staff" };
    }
    case "department_head_taken":
      return { ok: false, error: E.headTaken };
    case "department_job_elsewhere":
      return { ok: false, error: E.jobElsewhere };
    case "not_admin":
      return { ok: false, error: ADMIN_COPY.refusals.notAdmin };
    case "in_use":
      // A person or a department that went while the page was open.
      return { ok: false, error: E.gone };
    case "invalid":
      return { ok: false, error: E.notAnOption, ...at };
    default:
      return failed(where, error);
  }
}

function done(): SetupResult {
  revalidatePath("/[school]", "layout");
  return { ok: true };
}

type Department = { id: string; name: string; builtInKey: string | null; isOn: boolean; workGoesTo: string | null };

/** One of the school's departments, or a refusal saying why not. */
async function readDepartment(actor: AdminActor, departmentId: string): Promise<{ ok: true; department: Department } | Refusal> {
  if (!isUuid(departmentId ?? "")) return { ok: false, error: E.gone };
  const res = await actor.supabase
    .from("departments")
    .select("id, name, built_in_key, is_on, work_goes_to")
    .eq("school_id", actor.schoolId)
    .eq("id", departmentId)
    .maybeSingle();
  if (res.error) return { ok: false, error: COULDNT_REACH };
  if (!res.data) return { ok: false, error: E.gone };
  const d = res.data;
  return {
    ok: true,
    department: { id: d.id, name: d.name, builtInKey: d.built_in_key, isOn: d.is_on, workGoesTo: d.work_goes_to },
  };
}

type Member = {
  id: string;
  departmentId: string;
  staffId: string;
  from: string;
  to: string | null;
  isHead: boolean;
  headFrom: string | null;
  headTo: string | null;
  carriesAccess: boolean;
};

/** One place in a department, or a refusal saying why not. */
async function readMember(actor: AdminActor, memberId: string): Promise<{ ok: true; member: Member } | Refusal> {
  if (!isUuid(memberId ?? "")) return { ok: false, error: E.gone };
  const res = await actor.supabase
    .from("department_members")
    .select("id, department_id, staff_id, valid_from, valid_to, is_head, head_from, head_to, carries_access")
    .eq("school_id", actor.schoolId)
    .eq("id", memberId)
    .maybeSingle();
  if (res.error) return { ok: false, error: COULDNT_REACH };
  if (!res.data) return { ok: false, error: E.gone };
  const m = res.data;
  return {
    ok: true,
    member: {
      id: m.id,
      departmentId: m.department_id,
      staffId: m.staff_id,
      from: m.valid_from,
      to: m.valid_to,
      isHead: m.is_head,
      headFrom: m.head_from,
      headTo: m.head_to,
      carriesAccess: m.carries_access,
    },
  };
}

type Job = { id: string; departmentId: string; name: string; builtInKey: string | null; retired: boolean };

async function readJob(actor: AdminActor, jobId: string): Promise<{ ok: true; job: Job } | Refusal> {
  if (!isUuid(jobId ?? "")) return { ok: false, error: E.gone };
  const res = await actor.supabase
    .from("department_jobs")
    .select("id, department_id, name, built_in_key, retired_at")
    .eq("school_id", actor.schoolId)
    .eq("id", jobId)
    .maybeSingle();
  if (res.error) return { ok: false, error: COULDNT_REACH };
  if (!res.data) return { ok: false, error: E.gone };
  const j = res.data;
  return { ok: true, job: { id: j.id, departmentId: j.department_id, name: j.name, builtInKey: j.built_in_key, retired: j.retired_at !== null } };
}

/** A department's name and what it is for, checked as the database will check them. */
function checkDepartment(input: { name: string; purpose: string | null }):
  | { ok: true; name: string; purpose: string | null }
  | Refusal {
  const name = cleanName(input?.name);
  const purpose = cleanName(input?.purpose) || null;
  if (!name) return { ok: false, error: E.nameMissing, field: "name" };
  if (name.length > DEPARTMENT_NAME_MAX) return { ok: false, error: E.nameTooLong, field: "name" };
  if (purpose && purpose.length > DEPARTMENT_PURPOSE_MAX) return { ok: false, error: E.purposeTooLong, field: "description" };
  return { ok: true, name, purpose };
}

function checkJobName(raw: unknown): { ok: true; name: string } | Refusal {
  const name = cleanName(raw);
  if (!name) return { ok: false, error: E.jobMissing, field: "name" };
  if (name.length > DEPARTMENT_JOB_MAX) return { ok: false, error: E.jobTooLong, field: "name" };
  return { ok: true, name };
}

// ─── departments ─────────────────────────────────────────────────────────────

/** Adds one of the school's own departments, switched off, last in its list. */
export async function addDepartment(slug: string, input: { name: string; purpose: string | null }): Promise<SetupResult> {
  const checked = checkDepartment(input);
  if (!checked.ok) return checked;
  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  const { actor } = gate;

  const last = await actor.supabase
    .from("departments")
    .select("sort_order")
    .eq("school_id", actor.schoolId)
    .order("sort_order", { ascending: false })
    .limit(1);
  if (last.error) return { ok: false, error: COULDNT_REACH };
  const sortOrder = Math.min(32000, (last.data?.[0]?.sort_order ?? 0) + 10);

  const row = await actor.supabase
    .from("departments")
    .insert({ school_id: actor.schoolId, name: checked.name, purpose: checked.purpose, sort_order: sortOrder })
    .select("id")
    .single();
  if (row.error) {
    if (setupErrorKind(row.error) === "duplicate") return { ok: false, error: E.nameTaken, field: "name" };
    return writeRefusal(row.error, "department insert");
  }

  await recordEvent(actor.supabase, {
    schoolId: actor.schoolId,
    actorId: actor.staffId,
    entityType: "department",
    entityId: row.data.id,
    action: "department.added",
    payload: { name: checked.name, purpose: checked.purpose },
  });
  revalidatePath("/[school]", "layout");
  return { ok: true, id: row.data.id };
}

/** Renames a department or changes what it is for. Rahat's own keep their key, so a renamed Finance is still Finance to Rahat. */
export async function changeDepartment(
  slug: string,
  departmentId: string,
  input: { name: string; purpose: string | null },
): Promise<SetupResult> {
  const checked = checkDepartment(input);
  if (!checked.ok) return checked;
  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  const { actor } = gate;
  const found = await readDepartment(actor, departmentId);
  if (!found.ok) return found;

  const row = await actor.supabase
    .from("departments")
    .update({ name: checked.name, purpose: checked.purpose })
    .eq("school_id", actor.schoolId)
    .eq("id", found.department.id)
    .select("id")
    .maybeSingle();
  if (row.error) {
    if (setupErrorKind(row.error) === "duplicate") return { ok: false, error: E.nameTaken, field: "name" };
    return writeRefusal(row.error, "department update");
  }
  if (!row.data) return { ok: false, error: E.gone };

  await recordEvent(actor.supabase, {
    schoolId: actor.schoolId,
    actorId: actor.staffId,
    entityType: "department",
    entityId: found.department.id,
    action: "department.changed",
    payload: { from: { name: found.department.name }, to: { name: checked.name, purpose: checked.purpose } },
  });
  return done();
}

/** Switches a department on: the database lets it only once someone is in it for every day ahead. */
export async function switchDepartmentOn(slug: string, departmentId: string): Promise<SetupResult> {
  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  const { actor } = gate;
  const found = await readDepartment(actor, departmentId);
  if (!found.ok) return found;
  if (found.department.isOn) return done();

  const row = await actor.supabase
    .from("departments")
    .update({ is_on: true })
    .eq("school_id", actor.schoolId)
    .eq("id", found.department.id)
    .select("id")
    .maybeSingle();
  if (row.error) return writeRefusal(row.error, "department switch on");
  if (!row.data) return { ok: false, error: E.gone };

  await recordEvent(actor.supabase, {
    schoolId: actor.schoolId,
    actorId: actor.staffId,
    entityType: "department",
    entityId: found.department.id,
    action: "department.switched_on",
    payload: { name: found.department.name },
  });
  return done();
}

/**
 * Switches a department off, naming the switched-on department that takes
 * its work; for one already off, changes where its work goes. The Office is
 * never switched off, and a department another's work comes to stays on
 * until that work is sent elsewhere: the database decides both.
 */
export async function switchDepartmentOff(slug: string, departmentId: string, workGoesTo: string): Promise<SetupResult> {
  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  const { actor } = gate;
  const found = await readDepartment(actor, departmentId);
  if (!found.ok) return found;
  if (found.department.builtInKey === OFFICE_KEY) return { ok: false, error: E.officeStaysOn(found.department.name) };
  if (!isUuid(workGoesTo ?? "") || workGoesTo === found.department.id) {
    return { ok: false, error: E.workGoesWhere, field: "value" };
  }
  const target = await readDepartment(actor, workGoesTo);
  if (!target.ok) return target.error === COULDNT_REACH ? target : { ok: false, error: E.workGoesWhere, field: "value" };
  if (!target.department.isOn) return { ok: false, error: E.workGoesWhere, field: "value" };

  const row = await actor.supabase
    .from("departments")
    .update({ is_on: false, work_goes_to: target.department.id })
    .eq("school_id", actor.schoolId)
    .eq("id", found.department.id)
    .select("id")
    .maybeSingle();
  if (row.error) return writeRefusal(row.error, "department switch off");
  if (!row.data) return { ok: false, error: E.gone };

  await recordEvent(actor.supabase, {
    schoolId: actor.schoolId,
    actorId: actor.staffId,
    entityType: "department",
    entityId: found.department.id,
    action: found.department.isOn ? "department.switched_off" : "department.work_moved",
    payload: { name: found.department.name, workGoesTo: target.department.id, workGoesToName: target.department.name },
  });
  return done();
}

// ─── who is in a department ──────────────────────────────────────────────────

/** Puts a member of staff in a department from a day: today unless the admin says otherwise. */
export async function addDepartmentMember(
  slug: string,
  departmentId: string,
  input: { staffId: string; from: string },
): Promise<SetupResult> {
  if (!isUuid(input?.staffId ?? "")) return { ok: false, error: E.personGone, field: "staff" };
  if (!isDate(input?.from)) return { ok: false, error: E.badDate, field: "from" };
  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  const { actor } = gate;
  const found = await readDepartment(actor, departmentId);
  if (!found.ok) return found;

  const person = await actor.supabase
    .from("staff")
    .select("id, full_name, email")
    .eq("school_id", actor.schoolId)
    .eq("id", input.staffId)
    .maybeSingle();
  if (person.error) return { ok: false, error: COULDNT_REACH };
  if (!person.data) return { ok: false, error: E.personGone, field: "staff" };

  const row = await actor.supabase
    .from("department_members")
    .insert({ school_id: actor.schoolId, department_id: found.department.id, staff_id: person.data.id, valid_from: input.from })
    .select("id")
    .single();
  if (row.error) return writeRefusal(row.error, "department member insert", "from");

  await recordEvent(actor.supabase, {
    schoolId: actor.schoolId,
    actorId: actor.staffId,
    entityType: "department_member",
    entityId: row.data.id,
    action: "department.member_added",
    payload: { department: found.department.name, departmentId: found.department.id, staffId: person.data.id, from: input.from },
  });
  revalidatePath("/[school]", "layout");
  return { ok: true, id: row.data.id };
}

/** Ends a place in a department on its last day; refused when that would leave a switched-on department with nobody. */
export async function endDepartmentMember(slug: string, memberId: string, on: string): Promise<SetupResult> {
  if (!isDate(on)) return { ok: false, error: E.badDate, field: "endsOn" };
  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  const { actor } = gate;
  const found = await readMember(actor, memberId);
  if (!found.ok) return found;
  const m = found.member;
  if (on < m.from) return { ok: false, error: E.endBeforeStart, field: "endsOn" };

  const row = await actor.supabase
    .from("department_members")
    .update({ valid_to: on })
    .eq("school_id", actor.schoolId)
    .eq("id", m.id)
    .select("id")
    .maybeSingle();
  if (row.error) return writeRefusal(row.error, "department member end", "endsOn");
  if (!row.data) return { ok: false, error: E.gone };

  await recordEvent(actor.supabase, {
    schoolId: actor.schoolId,
    actorId: actor.staffId,
    entityType: "department_member",
    entityId: m.id,
    action: "department.member_ended",
    payload: { departmentId: m.departmentId, staffId: m.staffId, endedBefore: m.to, endsOn: on },
  });
  return done();
}

/**
 * Removes a place put in by mistake. Only one that has held no day before
 * today: a place that has stood keeps its record and is ended instead. The
 * database still refuses a removal that would leave a switched-on
 * department with nobody.
 */
export async function removeDepartmentMember(slug: string, memberId: string): Promise<SetupResult> {
  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  const { actor } = gate;
  const found = await readMember(actor, memberId);
  if (!found.ok) return found;
  const m = found.member;
  if (m.from < todayInIndia()) return { ok: false, error: E.startedAlready };

  const row = await actor.supabase
    .from("department_members")
    .delete()
    .eq("school_id", actor.schoolId)
    .eq("id", m.id)
    .select("id")
    .maybeSingle();
  if (row.error) return writeRefusal(row.error, "department member delete");
  if (!row.data) return { ok: false, error: E.gone };

  // The database writes the removal's "department.member_removed" line in the events ledger itself, in the same
  // transaction (department_member_removed_line(), migration 20261122040000): the rule that keeps someone taken out
  // of the Office out of it reads that line, so it must not rest on recordEvent, which is best-effort.
  return done();
}

/**
 * Makes a member the department's head from today (or from their place's
 * first day, when it begins later), or ends their headship. A head has days
 * of their own (migration 20261121120000), so a member who has been in the
 * department for years can follow a head whose place or headship has ended,
 * and Rahat keeps the record of who was head when. One head at a time: the
 * database refuses a second on the same days.
 *
 * "No longer head" ends a headship that began before today on yesterday, so
 * someone else can be head from today; one that begins today or later was
 * not yet held, and is taken off.
 */
export async function setDepartmentHead(slug: string, memberId: string, isHead: boolean): Promise<SetupResult> {
  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  const { actor } = gate;
  const found = await readMember(actor, memberId);
  if (!found.ok) return found;
  const m = found.member;
  const today = todayInIndia();
  const now = headshipOn(m, today);
  const make = Boolean(isHead);
  if (make ? now === "now" || now === "later" : now !== "now" && now !== "later") return done();

  let change: { is_head: boolean; head_from: string | null; head_to: string | null };
  if (make) {
    const from = m.from > today ? m.from : today;
    if (m.to !== null && m.to < from) return { ok: false, error: E.placeEnded };
    change = { is_head: true, head_from: from, head_to: null };
  } else {
    change =
      m.headFrom !== null && m.headFrom < today
        ? { is_head: true, head_from: m.headFrom, head_to: dayBefore(today) }
        : { is_head: false, head_from: null, head_to: null };
  }

  const row = await actor.supabase
    .from("department_members")
    .update(change)
    .eq("school_id", actor.schoolId)
    .eq("id", m.id)
    .select("id")
    .maybeSingle();
  if (row.error) return writeRefusal(row.error, "department head");
  if (!row.data) return { ok: false, error: E.gone };

  await recordEvent(actor.supabase, {
    schoolId: actor.schoolId,
    actorId: actor.staffId,
    entityType: "department_member",
    entityId: m.id,
    action: make ? "department.head_set" : "department.head_cleared",
    // An earlier headship this place held is written over by a new one: the ledger keeps its days.
    payload: {
      departmentId: m.departmentId,
      staffId: m.staffId,
      headFrom: change.head_from,
      headTo: change.head_to,
      ...(m.isHead ? { before: { headFrom: m.headFrom, headTo: m.headTo } } : {}),
    },
  });
  return done();
}

/**
 * Ticks or unticks the access a place in Finance, Medical, Transport or Library carries (D5;
 * migration 20261122070000): unticked, the member still receives the
 * department's work, but being in it no longer lets them see every
 * employee's salary, or every child's health information (the owner, 20
 * November 2026: "Ms Kapoor joins Finance for fee receipts but should not
 * see salaries"). What their kind of account allows, and what the Staff page
 * gives or takes away, stays as it is. A department that carries no access
 * has nothing to untick, and nor has the Office, whose work comes with being in
 * it (Harsh, 26 December 2026).
 */
export async function setDepartmentAccess(slug: string, memberId: string, carries: boolean): Promise<SetupResult> {
  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  const { actor } = gate;
  const found = await readMember(actor, memberId);
  if (!found.ok) return found;
  const m = found.member;
  const department = await readDepartment(actor, m.departmentId);
  if (!department.ok) return department;
  const access = departmentAccess(department.department.builtInKey);
  if (access === null) return { ok: false, error: E.noAccess };
  if (!accessHasTick(access)) return { ok: false, error: E.officeNoTick(department.department.name) };
  const want = Boolean(carries);
  if (m.carriesAccess === want) return done();

  const row = await actor.supabase
    .from("department_members")
    .update({ carries_access: want })
    .eq("school_id", actor.schoolId)
    .eq("id", m.id)
    .select("id")
    .maybeSingle();
  if (row.error) return writeRefusal(row.error, "department access");
  if (!row.data) return { ok: false, error: E.gone };

  await recordEvent(actor.supabase, {
    schoolId: actor.schoolId,
    actorId: actor.staffId,
    entityType: "department_member",
    entityId: m.id,
    action: "department.access_set",
    payload: { departmentId: m.departmentId, staffId: m.staffId, carriesAccess: want },
  });
  return done();
}

// ─── named jobs ──────────────────────────────────────────────────────────────

/** Adds a named job of the school's own to a department: a label a colleague can see. */
export async function addDepartmentJob(slug: string, departmentId: string, input: { name: string }): Promise<SetupResult> {
  const checked = checkJobName(input?.name);
  if (!checked.ok) return checked;
  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  const { actor } = gate;
  const found = await readDepartment(actor, departmentId);
  if (!found.ok) return found;

  const row = await actor.supabase
    .from("department_jobs")
    .insert({ school_id: actor.schoolId, department_id: found.department.id, name: checked.name })
    .select("id")
    .single();
  if (row.error) {
    if (setupErrorKind(row.error) === "duplicate") return { ok: false, error: E.jobTaken, field: "name" };
    return writeRefusal(row.error, "department job insert");
  }

  await recordEvent(actor.supabase, {
    schoolId: actor.schoolId,
    actorId: actor.staffId,
    entityType: "department_job",
    entityId: row.data.id,
    action: "department.job_added",
    payload: { departmentId: found.department.id, name: checked.name },
  });
  revalidatePath("/[school]", "layout");
  return { ok: true, id: row.data.id };
}

/** Renames a named job. Rahat's own keep their key, so a renamed Payslips is still the one Rahat sends work to. */
export async function renameDepartmentJob(slug: string, jobId: string, input: { name: string }): Promise<SetupResult> {
  const checked = checkJobName(input?.name);
  if (!checked.ok) return checked;
  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  const { actor } = gate;
  const found = await readJob(actor, jobId);
  if (!found.ok) return found;
  if (found.job.retired) return { ok: false, error: E.gone };

  const row = await actor.supabase
    .from("department_jobs")
    .update({ name: checked.name })
    .eq("school_id", actor.schoolId)
    .eq("id", found.job.id)
    .select("id")
    .maybeSingle();
  if (row.error) {
    if (setupErrorKind(row.error) === "duplicate") return { ok: false, error: E.jobTaken, field: "name" };
    return writeRefusal(row.error, "department job rename");
  }
  if (!row.data) return { ok: false, error: E.gone };

  await recordEvent(actor.supabase, {
    schoolId: actor.schoolId,
    actorId: actor.staffId,
    entityType: "department_job",
    entityId: found.job.id,
    action: "department.job_renamed",
    payload: { from: found.job.name, to: checked.name },
  });
  return done();
}

/**
 * Stops using a named job of the school's own; whoever held it no longer
 * does. Rahat's own jobs stay in use, because Rahat sends their work to
 * whoever holds them.
 */
export async function retireDepartmentJob(slug: string, jobId: string): Promise<SetupResult> {
  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  const { actor } = gate;
  const found = await readJob(actor, jobId);
  if (!found.ok) return found;
  if (found.job.builtInKey !== null) return { ok: false, error: E.jobRahat };
  if (found.job.retired) return done();

  // Retired first: a job no longer in use is given to nobody (its guard),
  // and the page shows no holder of a retired job, so a failure between the
  // two writes leaves nothing anyone sees.
  const row = await actor.supabase
    .from("department_jobs")
    .update({ retired_at: new Date().toISOString() })
    .eq("school_id", actor.schoolId)
    .eq("id", found.job.id)
    .select("id")
    .maybeSingle();
  if (row.error) return writeRefusal(row.error, "department job retire");
  if (!row.data) return { ok: false, error: E.gone };
  const holders = await actor.supabase
    .from("department_member_jobs")
    .delete()
    .eq("school_id", actor.schoolId)
    .eq("job_id", found.job.id)
    .select("member_id");
  if (holders.error) console.error("[setup-departments] retired job's holders not cleared:", holders.error);

  await recordEvent(actor.supabase, {
    schoolId: actor.schoolId,
    actorId: actor.staffId,
    entityType: "department_job",
    entityId: found.job.id,
    action: "department.job_retired",
    // A clear that failed records no holders it cannot name: null says "not known", never "nobody".
    payload: { name: found.job.name, heldBy: holders.error ? null : (holders.data ?? []).map((h) => h.member_id) },
  });
  return done();
}

/** Gives a member a named job of their own department. */
export async function giveDepartmentJob(slug: string, memberId: string, jobId: string): Promise<SetupResult> {
  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  const { actor } = gate;
  const [member, job] = await Promise.all([readMember(actor, memberId), readJob(actor, jobId)]);
  if (!member.ok) return member;
  if (!job.ok) return job;
  if (job.job.departmentId !== member.member.departmentId || job.job.retired) return { ok: false, error: E.jobElsewhere };

  const row = await actor.supabase
    .from("department_member_jobs")
    .insert({ school_id: actor.schoolId, member_id: member.member.id, job_id: job.job.id })
    .select("member_id")
    .single();
  if (row.error) {
    if (setupErrorKind(row.error) === "duplicate") return { ok: false, error: E.jobHeld };
    return writeRefusal(row.error, "department job give");
  }

  await recordEvent(actor.supabase, {
    schoolId: actor.schoolId,
    actorId: actor.staffId,
    entityType: "department_job",
    entityId: job.job.id,
    action: "department.job_given",
    payload: { name: job.job.name, memberId: member.member.id, staffId: member.member.staffId },
  });
  return done();
}

/** Takes a named job back from a member. */
export async function takeBackDepartmentJob(slug: string, memberId: string, jobId: string): Promise<SetupResult> {
  if (!isUuid(memberId ?? "") || !isUuid(jobId ?? "")) return { ok: false, error: E.gone };
  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  const { actor } = gate;

  const row = await actor.supabase
    .from("department_member_jobs")
    .delete()
    .eq("school_id", actor.schoolId)
    .eq("member_id", memberId)
    .eq("job_id", jobId)
    .select("member_id")
    .maybeSingle();
  if (row.error) return writeRefusal(row.error, "department job take back");
  if (!row.data) return { ok: false, error: E.gone };

  await recordEvent(actor.supabase, {
    schoolId: actor.schoolId,
    actorId: actor.staffId,
    entityType: "department_job",
    entityId: jobId,
    action: "department.job_taken_back",
    payload: { memberId },
  });
  return done();
}
