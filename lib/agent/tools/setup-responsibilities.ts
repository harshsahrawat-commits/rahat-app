/**
 * The admin's School set-up for Class teachers and the school's other
 * responsibilities (the Rahat bar, pull request 14, School set-up part 2;
 * docs/school-architecture.md, part 7): a read of each Section's Class
 * teacher, who holds the school's other responsibilities and the school's
 * list of them, and cards for the Staff page's own steps: a Class teacher
 * given or handed over from a day; a responsibility given; either ended on
 * its last day; a responsibility added to the list, removed, stopped or used
 * again.
 *
 * "Make Sunita Class teacher of 4-B from Monday" proposes the card "Sunita
 * Teacher Test is Class teacher of 4-B", which changes nothing until the
 * admin presses Approve (lib/agent/changes/setup-responsibilities.ts and
 * ./setup-responsibilities-run.ts there).
 *
 * School set-up is the admin's, as its pages are: anyone else is told so
 * plainly. Every read and every change runs under the admin's own sign-in.
 *
 * The reads are handed in, so the tests run without a database.
 */

import { z } from "zod";
import { readResponsibilities, readResponsibilityKinds, readStudentGroups } from "@/app/[school]/admin/staff/read";
import { addDays } from "@/lib/calendar/days";
import { formatDate } from "@/lib/dates";
import { readData } from "@/lib/supabase/read-guard";
import { oneClassNamed } from "@/lib/school/presets";
import { RESPONSIBILITY_CODE } from "@/lib/school/responsibilities";
import { endsAfter, firstToStart, runsOnOrAfter } from "@/lib/school/still-running";
import { IN_CHARGE_CODE, isHouseColour, isStudentGroupKind, STUDENT_GROUP_KINDS, studentGroupCalled, type HouseColour, type StudentGroupKind } from "@/lib/school/student-groups";
import { codeFor } from "@/lib/school/validate";
import {
  ADD_RESPONSIBILITY_TOOL,
  ClassTeacherGive,
  ClassTeacherHandOver,
  END_RESPONSIBILITY_TOOL,
  GIVE_CLASS_TEACHER_TOOL,
  GIVE_RESPONSIBILITY_TOOL,
  HAND_OVER_CLASS_TEACHER_TOOL,
  heldWords,
  REMOVE_RESPONSIBILITY_TOOL,
  RESPONSIBILITY_IN_USE_TOOL,
  ResponsibilityEnd,
  ResponsibilityGive,
  ResponsibilityInUse,
  ResponsibilityKindAdd,
  ResponsibilityKindRef,
  SETUP_DUTY_TITLES,
} from "../changes/setup-responsibilities";
import { andWords } from "../changes/setup-teaching";
import { pickGroup, withKind } from "./club-names";
import { findSection, type StaffToolContext } from "./context";
import { classNamed } from "./office";
import { card, not, notTheAdmin, REAL_SETUP_READS, SESSION, sessionNamed, squash, type SetupClass, type SetupReads } from "./setup";
import { personNamed, REAL_SETUP_TEACHING_READS, type SetupTeachingReads, type TeachPerson, type TeachSection, type TeachSubject } from "./setup-teaching";
import type { AnyRahatTool, RahatTool, ToolOutcome } from "./shape";

/** One of the responsibilities the school can give: Rahat's Class teacher, or one of the school's own list. */
export type DutyKind = { code: string; label: string; builtIn: boolean; preset: boolean; archived: boolean; scope: "section" | "classes" | "subject" | "none" };
export type DutyHeld = {
  id: string;
  staffId: string;
  code: string;
  sectionId: string | null;
  classId: string | null;
  subjectId: string | null;
  classIds: string[] | null;
  /** A Leave approver's departments (audit F-059); null for none. */
  departmentIds: string[] | null;
  /** The house, club or team it is for, and its name: "Chess Club"; null for any other. */
  studentGroupId: string | null;
  studentGroup: string | null;
  from: string;
  to: string | null;
};
/** One of the school's departments, as the Staff page offers them to a Leave approver when switched on. */
export type DutyDepartment = { id: string; name: string; on: boolean };
/** One of the school's houses, clubs or teams, running or closed, which someone may be put in charge of. */
export type DutyGroup = { id: string; kind: StudentGroupKind; name: string; colour: HouseColour | null; closedOn: string | null };

export type SetupDutyReads = Pick<SetupReads, "sessions" | "classes"> &
  Pick<SetupTeachingReads, "sections" | "staff" | "subjects"> & {
    kinds(ctx: StaffToolContext): Promise<DutyKind[]>;
    /** Every responsibility held at the school, ended or not, newest first. */
    held(ctx: StaffToolContext): Promise<DutyHeld[]>;
    /** The school's departments in its order, switched on or off. */
    departments(ctx: StaffToolContext): Promise<DutyDepartment[]>;
    /** The school's houses, clubs and teams, by name; read only when a job may be of one. */
    studentGroups(ctx: StaffToolContext): Promise<DutyGroup[]>;
  };

export const REAL_SETUP_DUTY_READS: SetupDutyReads = {
  sessions: REAL_SETUP_READS.sessions,
  classes: REAL_SETUP_READS.classes,
  sections: REAL_SETUP_TEACHING_READS.sections,
  staff: REAL_SETUP_TEACHING_READS.staff,
  subjects: REAL_SETUP_TEACHING_READS.subjects,
  async kinds(ctx) {
    // As the Staff page reads them: Rahat's own first, then the school's list in its order.
    return (await readResponsibilityKinds(ctx.db, ctx.schoolId)).map((k) => ({ code: k.code, label: k.label, builtIn: k.builtIn, preset: k.preset, archived: k.archived, scope: k.scope }));
  },
  async held(ctx) {
    const rows = await readResponsibilities(ctx.db, ctx.schoolId);
    const { called: groupName } = await readStudentGroups(ctx.db, ctx.schoolId, rows);
    return rows.map((r) => ({
      id: r.id,
      staffId: r.staff_id,
      code: r.code,
      sectionId: r.section_id,
      classId: r.class_level_id,
      subjectId: r.subject_id,
      classIds: r.class_level_ids,
      departmentIds: r.department_ids ?? null,
      studentGroupId: r.student_group_id ?? null,
      studentGroup: r.student_group_id ? (groupName.get(r.student_group_id) ?? null) : null,
      from: r.valid_from,
      to: r.valid_to,
    }));
  },
  async departments(ctx) {
    const rows = readData(await ctx.db.from("departments").select("id, name, is_on").eq("school_id", ctx.schoolId).order("sort_order").order("name")) ?? [];
    return rows.map((d) => ({ id: d.id, name: d.name, on: d.is_on }));
  },
  async studentGroups(ctx) {
    const rows = readData(await ctx.db.from("student_groups").select("id, kind, name, colour, closed_on").eq("school_id", ctx.schoolId).order("name")) ?? [];
    return rows.flatMap((g) => (isStudentGroupKind(g.kind) ? [{ id: g.id, kind: g.kind, name: g.name, colour: isHouseColour(g.colour) ? g.colour : null, closedOn: g.closed_on }] : []));
  },
};

const CLASS_TEACHER = "class_teacher";
/** Past this many rows the read asks for a Section or a person rather than list them all. */
const MOST_ROWS = 400;
const DATE = z.iso.date().nullable();
const PERSON = z.string().trim().min(1).max(80);
const DUTY = z.string().trim().min(1).max(60);

export function setupDutyTools(ctx: StaffToolContext, reads: SetupDutyReads = REAL_SETUP_DUTY_READS): AnyRahatTool[] {
  async function load(asked: string | null) {
    const s = sessionNamed(await reads.sessions(ctx), asked);
    if (!("id" in s)) return s;
    const [sections, staff, subjects, classes, kinds, held, departments] = await Promise.all([
      reads.sections(ctx, s.id),
      reads.staff(ctx),
      reads.subjects(ctx),
      reads.classes(ctx),
      reads.kinds(ctx),
      reads.held(ctx),
      reads.departments(ctx),
    ]);
    const person = new Map(staff.map((p) => [p.id, p.name] as const));
    const label = new Map(sections.map((x) => [x.id, x.label] as const));
    const kindLabel = new Map(kinds.map((k) => [k.code, k.label] as const));
    /** Holding it through its last day, as the Staff page reads it (#400). */
    const holdsNow = (h: DutyHeld) => h.to === null || h.to >= ctx.today;
    /** What is held, in words: "Class teacher of 4-A", "Head of department (Mathematics)". */
    const what = (h: DutyHeld) => {
      if (h.code === CLASS_TEACHER) return `Class teacher of ${h.sectionId ? (label.get(h.sectionId) ?? "a Section of another session") : "a Section"}`;
      const kind = kinds.find((k) => k.code === h.code);
      return heldWords({
        responsibility: kindLabel.get(h.code) ?? h.code,
        section: h.sectionId ? (label.get(h.sectionId) ?? null) : null,
        // As the Staff pages word it: the one Class alone never limits a job given for Classes (#1578).
        className: classes.find((c) => c.id === oneClassNamed({ code: h.code, class_level_id: h.classId }))?.name ?? null,
        subject: h.subjectId ? (subjects.find((x) => x.id === h.subjectId)?.name ?? null) : null,
        classNames: (h.classIds ?? []).map((id) => classes.find((c) => c.id === id)?.name ?? "").filter(Boolean),
        forClasses: kind?.scope === "classes",
        departmentNames: (h.departmentIds ?? []).map((id) => departments.find((d) => d.id === id)?.name ?? "").filter(Boolean),
        studentGroup: h.studentGroup,
      });
    };
    const since = (h: DutyHeld) => (h.to === null ? `from ${formatDate(h.from)}` : `${formatDate(h.from)} to ${formatDate(h.to)}`);
    return { s, sections, staff, subjects, classes, kinds, held, departments, person, label, holdsNow, what, since };
  }
  type Loaded = Exclude<Awaited<ReturnType<typeof load>>, ToolOutcome>;

  const noSection = (r: Loaded, asked: string | null): ToolOutcome => ({
    output: { notFound: asked ? `No Section called "${asked}" in ${r.s.name}.` : "Ask the admin which Section.", sections: r.sections.map((x) => x.label) },
    line: "Which Section?",
  });
  const sectionOf = (r: Loaded, asked: string | null): TeachSection | ToolOutcome => {
    const x = asked ? findSection(r.sections, asked) : null;
    return x ? r.sections.find((y) => y.id === x.id)! : noSection(r, asked);
  };
  /** A member of staff the Staff page lets the admin give something: they can sign in and have not left. */
  function personOf(r: Loaded, asked: string | null): TeachPerson | ToolOutcome {
    if (!asked) return not("Ask the admin who.", "Who?");
    const found = personNamed(r.staff, asked);
    if (Array.isArray(found)) {
      return found.length > 1
        ? { output: { several: `More than one person on the staff fits "${asked}": ask the admin which.`, people: found.slice(0, 10).map((p) => p.name) }, line: "Which person?" }
        : { output: { notFound: `No one on the staff is called "${asked}".` }, line: "Who?" };
    }
    return found;
  }
  /** One of the school's own responsibilities, by its name. */
  function kindOf(r: Loaded, asked: string | null): DutyKind | ToolOutcome {
    const own = r.kinds.filter((k) => !k.builtIn);
    const list = { responsibilities: own.filter((k) => !k.archived).map((k) => k.label), ...(own.some((k) => k.archived) ? { notInUse: own.filter((k) => k.archived).map((k) => k.label) } : {}) };
    if (!asked) return { output: { notFound: "Ask the admin which responsibility.", ...list }, line: "Which responsibility?" };
    if (squash(asked) === squash("Class teacher")) return not("Class teacher is set with change_class_teacher.", "Class teacher");
    const found = personNamed(
      own.map((k) => ({ ...k, name: k.label })),
      asked,
    );
    if (Array.isArray(found)) return { output: { notFound: `The school has no responsibility called "${asked}".`, ...list }, line: "Which responsibility?" };
    return own.find((k) => k.code === found.code)!;
  }

  const read: RahatTool<{ session: string | null; section: string | null; person: string | null }> = {
    name: "school_responsibilities",
    does: "read",
    description:
      "Class teachers and the school's other responsibilities, as the Staff page holds them, for a session (the current one by default): each Section's Class teacher now, who holds each of the school's other responsibilities now (in charge of a part of the school, head of department, examination duty, and the school's own) and where it applies, and the school's list of responsibilities, with those it has stopped using. With section, only that Section's Class teacher; with person, what that person holds now and held earlier. Only for the school's admin.",
    input: z.object({
      session: SESSION.nullable().describe('The session as the school names it ("2026-27"), or null for the current one'),
      section: z.string().trim().min(1).max(40).nullable().describe('A Section\'s label ("4-A"), or null'),
      person: PERSON.nullable().describe("A person's name, or null"),
    }),
    async run(a) {
      const no = notTheAdmin(ctx);
      if (no) return no;
      const r = await load(a.session);
      if ("output" in r) return r;

      if (a.person) {
        const p = personOf(r, a.person);
        if ("output" in p) return p;
        const theirs = r.held.filter((h) => h.staffId === p.id);
        const now = theirs.filter(r.holdsNow);
        const earlier = theirs.filter((h) => !r.holdsNow(h));
        return {
          output: {
            person: p.name,
            holdsNow: now.map((h) => `${r.what(h)} (${r.since(h)})`),
            ...(earlier.length > 0 ? { earlier: earlier.slice(0, 30).map((h) => `${r.what(h)} (${r.since(h)})`) } : {}),
            ...(p.teachable ? {} : { cannotBeGivenOne: "They can't sign in, or have left, so the Staff page can't give them a responsibility." }),
          },
          line: `${p.name}: ${now.length} held`,
        };
      }

      let sections = r.sections;
      if (a.section) {
        const x = sectionOf(r, a.section);
        if ("output" in x) return x;
        sections = [x];
      }
      const open = r.held.filter(r.holdsNow);
      const classTeachers = sections.map((x) => {
        const theirs = open.filter((h) => h.code === CLASS_TEACHER && h.sectionId === x.id);
        return `${x.label}: ${theirs.length > 0 ? theirs.map((h) => `${r.person.get(h.staffId) ?? ""} (${r.since(h)})`).join(", ") : "no Class teacher yet"}`;
      });
      const others = a.section ? [] : open.filter((h) => h.code !== CLASS_TEACHER).map((h) => `${r.what(h)}: ${r.person.get(h.staffId) ?? ""} (${r.since(h)})`);
      const own = r.kinds.filter((k) => !k.builtIn);
      if (classTeachers.length + others.length > MOST_ROWS) {
        return { output: { session: r.s.name, sections: sections.length, held: others.length, tooManyToList: "Ask about a Section or a person by name." }, line: `${sections.length} Sections` };
      }
      return {
        output: {
          session: r.s.name,
          classTeachers,
          ...(a.section ? {} : { otherResponsibilities: others, schoolsList: own.filter((k) => !k.archived).map((k) => k.label), notInUse: own.filter((k) => k.archived).map((k) => k.label) }),
        },
        line: `${classTeachers.length} Sections, ${others.length} other responsibilities`,
      };
    },
  };

  type ClassTeacherAsk = { do: "set" | "end"; session: string | null; section: string | null; person: string | null; on: string | null };

  const changeClassTeacher: RahatTool<ClassTeacherAsk> = {
    name: "change_class_teacher",
    does: "draft",
    description: [
      "Proposes, as a card, one of the Staff page's steps on a Section's Class teacher. A Section has one Class teacher at a time: set gives a Section with none its Class teacher from a day, or hands a Section over to a new one from a day (the one it has ends the day before); end ends the Class teacher's time on their last day.",
      "on is the first day for set and the last day for end, YYYY-MM-DD; null for today. session is the session's name, or null for the current one. None of these can be undone from the card. It changes nothing until the admin presses Approve. Only for the school's admin.",
    ].join(" "),
    input: z.object({
      do: z.enum(["set", "end"]),
      session: SESSION.nullable(),
      section: z.string().trim().min(1).max(40).nullable(),
      person: PERSON.nullable(),
      on: DATE.describe("YYYY-MM-DD, or null for today"),
    }),
    async run(a) {
      const no = notTheAdmin(ctx);
      if (no) return no;
      const r = await load(a.session);
      if ("output" in r) return r;
      const x = sectionOf(r, a.section);
      if ("output" in x) return x;
      const day = a.on ?? ctx.today;
      const theSections = r.held.filter((h) => h.code === CLASS_TEACHER && h.sectionId === x.id);
      // The Section's Class teacher on that day or after it, as the page's
      // hand-over reads it: no last day, or a last day on or after it, such as
      // the session's last day a school's own files give every row (#647).
      const current = firstToStart(theSections.filter((h) => runsOnOrAfter(h.to, day)));
      // One whose last day is still ahead, but before that day.
      const ending = theSections.find((h) => h.to !== null && h.to >= ctx.today && h.to < day) ?? null;

      if (a.do === "end") {
        if (!current) return ending ? not(`${r.person.get(ending.staffId)}'s time as Class teacher of ${x.label} already ends on ${formatDate(ending.to)}.`, "Already ending") : not(`${x.label} has no Class teacher now.`, "No Class teacher");
        const name = r.person.get(current.staffId) ?? "";
        if (!endsAfter(current.to, day)) return not(`${name}'s time as Class teacher of ${x.label} already ends on ${formatDate(current.to)}.`, "Already ending");
        if (a.person) {
          const p = personOf(r, a.person);
          if ("output" in p) return p;
          if (p.id !== current.staffId) return not(`${p.name} is not Class teacher of ${x.label}: ${name} is.`, "Someone else");
        }
        if (day < current.from) return not(`${name} became Class teacher of ${x.label} on ${formatDate(current.from)}: their last day can't be before that.`, "Before it started");
        const p = ResponsibilityEnd.safeParse({ assignmentId: current.id, what: `Class teacher of ${x.label}`, person: name, from: current.from, on: day, until: current.to });
        if (!p.success) return not("This could not be put on a card.", "Nothing to propose");
        return card(END_RESPONSIBILITY_TOOL, SETUP_DUTY_TITLES.end(name, `Class teacher of ${x.label}`), p.data, true, `end ${name}'s time as Class teacher of ${x.label}`);
      }

      const p = personOf(r, a.person);
      if ("output" in p) return p;
      if (!p.teachable) return not(`${p.name} can't sign in, or has left, so the Staff page can't make them a Class teacher.`, "Can't be given it");
      if (current?.staffId === p.id) return not(`${p.name} is already Class teacher of ${x.label}.`, "Already");
      if (current) {
        const was = r.person.get(current.staffId) ?? "";
        if (day <= current.from) return not(`${was} became Class teacher of ${x.label} on ${formatDate(current.from)}: a new one takes over from a later day. Ask the admin which day.`, "Which day?");
        const c = ClassTeacherHandOver.safeParse({ sectionId: x.id, label: x.label, session: r.s.name, fromAssignmentId: current.id, fromPerson: was, fromStarted: current.from, staffId: p.id, person: p.name, from: day });
        if (!c.success) return not("This could not be put on a card.", "Nothing to propose");
        return card(HAND_OVER_CLASS_TEACHER_TOOL, SETUP_DUTY_TITLES.handOver(p.name, x.label), c.data, true, `${p.name} takes over ${x.label}`);
      }
      // Nobody holds the Section on that day or after it: one whose last day
      // comes before it simply finishes, and the new one starts.
      const c = ClassTeacherGive.safeParse({ sectionId: x.id, label: x.label, session: r.s.name, staffId: p.id, person: p.name, from: day });
      if (!c.success) return not("This could not be put on a card.", "Nothing to propose");
      return card(GIVE_CLASS_TEACHER_TOOL, SETUP_DUTY_TITLES.giveClassTeacher(p.name, x.label), c.data, true, `${p.name} is Class teacher of ${x.label}`);
    },
  };

  type DutyAsk = {
    do: "give" | "end";
    session: string | null;
    responsibility: string | null;
    person: string | null;
    section: string | null;
    className: string | null;
    subject: string | null;
    classes: string[] | null;
    departments: string[] | null;
    /** The house, club or team they are put in charge of; for end, the one of several. */
    studentGroup?: string | null;
    on: string | null;
  };

  const changeDuty: RahatTool<DutyAsk> = {
    name: "change_responsibility",
    does: "draft",
    description: [
      "Proposes, as a card, one of the Staff page's steps on the school's responsibilities other than Class teacher: give gives a member of staff one from a day; end ends the one they hold on their last day, all of it, so name its Classes, departments, Section or subject only when the admin did.",
      "Where it applies: leave approver is given for Classes (classes, or className for one) and switched-on departments, such as Finance or the Office; in charge of a part of the school, substitution in charge, timetable in charge and Section allotment are given for Classes; none named means the whole school, so never leave out a Class or department the admin named. Head of department and subject coordinator take a subject. Whoever runs a house, a club or a team is given it by its name in studentGroup, with responsibility null: Rahat knows which responsibility it is. Rahat's others take no Class, Section or subject; the school's own may take one Class, a Section or a subject.",
      "responsibility is its name on the school's list. on is the first day for give and the last day for end, YYYY-MM-DD; null for today. Neither can be undone from the card. It changes nothing until the admin presses Approve. Only for the school's admin.",
    ].join(" "),
    input: z.object({
      do: z.enum(["give", "end"]),
      session: SESSION.nullable(),
      responsibility: DUTY.nullable(),
      person: PERSON.nullable(),
      section: z.string().trim().min(1).max(40).nullable(),
      className: z.string().trim().min(1).max(40).nullable(),
      subject: z.string().trim().min(1).max(60).nullable(),
      classes: z.array(z.string().trim().min(1).max(40)).max(30).nullable(),
      departments: z.array(z.string().trim().min(1).max(40)).max(20).nullable().describe("For Leave approver only: department names, or null"),
      studentGroup: z.string().trim().min(1).max(80).nullable().optional().describe("The house, club or team they are or will be in charge of, such as Chess Club; else null"),
      on: DATE.describe("YYYY-MM-DD, or null for today"),
    }),
    async run(a) {
      const no = notTheAdmin(ctx);
      if (no) return no;
      const r = await load(a.session);
      if ("output" in r) return r;
      const p = personOf(r, a.person);
      if ("output" in p) return p;
      const day = a.on ?? ctx.today;
      // Which house, club or team, before which responsibility: its kind says that.
      let group: DutyGroup | null = null;
      if (a.studentGroup) {
        const every = await reads.studentGroups(ctx);
        // To end her time, the ones she runs come first, then those she ran:
        // "Football", in a school with a club and a team of that name, is the one
        // of hers, whoever runs the other (#1811's and #1963's reviews).
        const hers = (is: (h: DutyHeld) => boolean) => every.filter((x) => r.held.some((h) => h.staffId === p.id && h.studentGroupId === x.id && is(h)));
        const g = pickGroup(every, a.studentGroup, a.do === "end" ? [hers((h) => endsAfter(h.to, day)), hers(() => true)] : []);
        if ("output" in g) return g;
        // The same job runs a club and a team, so the card says which when they share a name.
        group = { ...g, name: studentGroupCalled(every, g) };
      }
      const runsIt = group ? r.kinds.find((x) => x.code === IN_CHARGE_CODE[group.kind]) : undefined;
      const k = runsIt && !a.responsibility ? runsIt : kindOf(r, a.responsibility);
      if ("output" in k) return k;
      if (group && runsIt && k.code !== runsIt.code) return not(`Whoever is in charge of ${group.name} holds ${runsIt.label}, not ${k.label}: ask the admin which they mean.`, "Another responsibility");
      // A job held in a Section belongs to that Section's session, and nothing ends
      // it when the session does: one of another session's Sections is not held now (#1611's review).
      const ofThisSession = (h: DutyHeld) => h.sectionId === null || r.label.has(h.sectionId);
      const classOf = (asked: string): SetupClass | ToolOutcome =>
        classNamed(r.classes, asked) ?? { output: { notFound: `No Class called "${asked}".`, classes: r.classes.map((c) => c.name) }, line: "Which Class?" };
      let section: TeachSection | null = null;
      if (a.section) {
        const x = sectionOf(r, a.section);
        if ("output" in x) return x;
        section = x;
      }
      // Every Class the admin named, from the one-Class box or the list: a Class
      // dropped here left the card for the whole school (#1557).
      const classes: SetupClass[] = [];
      for (const asked of [...(a.className ? [a.className] : []), ...(a.classes ?? [])]) {
        const c = classOf(asked);
        if ("output" in c) return c;
        if (!classes.includes(c)) classes.push(c);
      }
      let subject: TeachSubject | null = null;
      if (a.subject) {
        const key = squash(a.subject);
        // An end may name a subject the school has stopped offering.
        subject = r.subjects.find((x) => (a.do === "end" || !x.archived) && (squash(x.name) === key || (x.shortName !== null && squash(x.shortName) === key))) ?? null;
        if (!subject) return { output: { notFound: `No subject offered called "${a.subject}".`, subjects: r.subjects.filter((x) => !x.archived).map((x) => x.name) }, line: "Which subject?" };
      }

      if (a.do === "end") {
        // A Leave approver's places are its Classes and departments (audit F-059).
        // An end may name a department switched off since.
        if ((a.departments ?? []).length > 0 && k.code !== "leave_approver") return not(`${k.label} is not given for departments: only Leave approver is.`, "Not for departments");
        const placeDepartments: DutyDepartment[] = [];
        for (const asked of a.departments ?? []) {
          const d = r.departments.find((x) => squash(x.name) === squash(asked));
          if (!d) return { output: { notFound: `No department called "${asked}".`, departments: r.departments.map((x) => x.name) }, line: "Which department?" };
          if (!placeDepartments.includes(d)) placeDepartments.push(d);
        }
        // Each house, club or team in someone's charge is a row of its own, so the
        // name picks among them; the others are what they keep (#1811's review).
        const ofTheJob = r.held.filter((h) => h.staffId === p.id && h.code === k.code);
        const held = group ? ofTheJob.filter((h) => h.studentGroupId === group.id) : ofTheJob;
        // One they ran before and not now is none they hold either, unless its past
        // last day is being moved earlier (#1821).
        if (group && !held.some((h) => runsOnOrAfter(h.to, ctx.today) || endsAfter(h.to, day))) {
          const others = ofTheJob.filter((h) => runsOnOrAfter(h.to, ctx.today) && ofThisSession(h));
          if (others.length > 0) return not(`${p.name} holds ${andWords(others.map(r.what))}, not for ${group.name}: ask the admin which they mean.`, "Not that one");
        }
        // An end ends all of a row, so it must be for just what was named. A job
        // given for Classes reaches its list alone: no list is the whole school.
        const reaches = (h: DutyHeld) => (k.scope === "classes" ? (h.classIds ?? []) : h.classId ? [h.classId] : []);
        // A Section's own Class named beside it says which Section, not a second place.
        const placeClasses = section && k.scope !== "classes" ? classes.filter((c) => c.id !== section.classId) : classes;
        const placesNamed = placeClasses.length + placeDepartments.length > 0;
        const just = (ids: readonly string[] | null, want: readonly { id: string }[]) => (ids ?? []).length === want.length && want.every((w) => (ids ?? []).includes(w.id));
        const mine = held.filter((h) => (!section || h.sectionId === section.id) && (!subject || h.subjectId === subject.id) && (!placesNamed || (just(reaches(h), placeClasses) && just(h.departmentIds, placeDepartments))));
        // The ones an end on that day changes: no last day, or a later one (#647).
        const theirs = mine.filter((h) => endsAfter(h.to, day));
        if (theirs.length === 0) {
          const ending = mine.find((h) => h.to !== null && h.to >= ctx.today);
          if (ending) return not(`${p.name}'s time as ${r.what(ending)} already ends on ${formatDate(ending.to)}.`, "Already ending");
          const otherwise = held.filter((h) => endsAfter(h.to, day));
          return otherwise.length > 0
            ? not(`${p.name} holds ${andWords(otherwise.map(r.what))}, not just what was named, and an end ends all of it: ask the admin.`, "Held differently")
            : not(`${p.name} does not hold ${k.label}${group ? ` for ${group.name}` : ""} now.`, "Doesn't hold it");
        }
        // A row that has begun by that day is the one an end on that day means; one
        // that starts later is picked only when none has begun (#1611's review).
        const begun = theirs.filter((h) => h.from <= day);
        const among = begun.length > 0 ? begun : theirs;
        // Two rows may both fit what was named, such as one for Class I and one for
        // Class I and Mathematics: the one that names nothing more is the one meant,
        // or the wider row could never be ended (#1611's review).
        const exactly = among.filter((h) => (section || h.sectionId === null) && (subject || h.subjectId === null) && (group || h.studentGroupId === null) && (placesNamed || (reaches(h).every((id) => id === section?.classId) && (h.departmentIds ?? []).length === 0)));
        const one = among.length === 1 ? among : exactly;
        if (one.length !== 1) return { output: { several: `${p.name} holds ${k.label} more than once: ask the admin which.`, held: theirs.map(r.what) }, line: "Which one?" };
        const h = one[0]!;
        if (day < h.from) return not(`${p.name} has held it since ${formatDate(h.from)}: their last day can't be before that.`, "Before it started");
        const what = r.what(h);
        // What else of the job goes on after that day is named on the card and in
        // the reply, so the admin never thinks the whole job is over (#1611's review).
        const keeps = ofTheJob.filter((x) => x !== h && endsAfter(x.to, day) && ofThisSession(x)).map((x) => (x.from > day ? `${r.what(x)} from ${formatDate(x.from)}` : r.what(x)));
        const c = ResponsibilityEnd.safeParse({ assignmentId: h.id, what, person: p.name, from: h.from, on: day, until: h.to, ...(keeps.length > 0 ? { keeps } : {}) });
        if (!c.success) return not("This could not be put on a card.", "Nothing to propose");
        const proposed = card(END_RESPONSIBILITY_TOOL, SETUP_DUTY_TITLES.end(p.name, what), c.data, true, `end ${p.name}'s time as ${what}`);
        return keeps.length > 0 ? { ...proposed, output: { ...(proposed.output as Record<string, unknown>), keeps: `${p.name} keeps ${andWords(keeps)}.` } } : proposed;
      }

      if (k.archived) return not(`The school has stopped using ${k.label}: use it again first.`, "Not in use");
      if (!p.teachable) return not(`${p.name} can't sign in, or has left, so the Staff page can't give them a responsibility.`, "Can't be given it");
      // A house, club or team is always named: the job alone would put nobody in charge of one.
      if (group?.closedOn) return not(`${group.name} is closed: it is opened again first, in School set-up, Clubs, houses and teams.`, "Closed");
      const kinds = STUDENT_GROUP_KINDS.filter((kind) => IN_CHARGE_CODE[kind] === k.code);
      if (!group && kinds.length > 0) {
        const running = (await reads.studentGroups(ctx)).filter((g) => g.closedOn === null);
        const called = kinds.flatMap((kind) => running.filter((g) => g.kind === kind).map(withKind));
        if (called.length > 0) return { output: { whichOne: `Ask the admin which ${kinds.join(" or ")}. For an activity that is none of these, it is given on the Staff page.`, called }, line: "Which one?" };
      }
      // Only a Leave approver is given for departments (audit F-059), and only switched-on ones, as the Staff page offers them.
      const departments: DutyDepartment[] = [];
      if ((a.departments ?? []).length > 0) {
        if (k.code !== "leave_approver") return not(`${k.label} is not given for departments: only Leave approver is.`, "Not for departments");
        const on = r.departments.filter((d) => d.on);
        for (const asked of a.departments ?? []) {
          const d = on.find((x) => squash(x.name) === squash(asked));
          if (!d) return { output: { notFound: `No switched-on department called "${asked}".`, departments: on.map((x) => x.name) }, line: "Which department?" };
          if (!departments.includes(d)) departments.push(d);
        }
      }
      // What a job can't be limited to is asked about, never dropped. Only the
      // school's own keeps a single Class beside it.
      const forClasses = k.scope === "classes";
      const cannot = [
        ...(!forClasses && k.preset ? classes.map((c) => c.name) : []),
        ...(section && (forClasses || k.preset) ? [section.label] : []),
        ...(subject && (forClasses || (k.preset && k.scope !== "subject")) ? [subject.name] : []),
      ];
      if (cannot.length > 0) {
        const limit = `${k.label} can't be limited to ${andWords(cannot)}`;
        const without = `ask the admin before giving it without ${cannot.length > 1 ? "those" : "that"}.`;
        // What it does take stays in the words, so it is not dropped on the second try.
        const takes = forClasses ? [...classes, ...departments].map((x) => x.name) : k.scope === "subject" && subject ? [subject.name] : [];
        const where = k.code === "leave_approver" ? "it is given for Classes, departments or the whole school, so ask the admin which." : "it is given for Classes or for the whole school, so ask the admin which Classes.";
        return not(takes.length > 0 ? `${limit}, only to ${andWords(takes)}: ${without}` : forClasses ? `${limit}: ${where}` : `${limit}: ${without}`, "Can't be limited");
      }
      if (k.scope !== "classes" && classes.length > 1) return not(`${k.label} takes one Class at most: ask the admin which.`, "Which Class?");
      const klass = k.scope === "classes" ? null : (classes[0] ?? null);
      // A second Class, department or subject is a second one, as the Staff page
      // and the database save it: only what they already hold it for is refused,
      // and the refusal says what that is (#1564). A job given for Classes reaches
      // its list and departments alone, none being the whole school (#1578), and
      // what a person's rows reach together counts; any other reaches its one Class
      // and subject together, a place left empty reaching every one.
      // Each house, club or team is a place of its own, held once.
      const live = r.held.filter((h) => h.staffId === p.id && h.code === k.code && h.studentGroupId === (group?.id ?? null) && runsOnOrAfter(h.to, day) && ofThisSession(h));
      const open = live.filter((h) => h.sectionId === (section?.id ?? null));
      const holds = (rows: DutyHeld[]) => `${p.name} already holds ${andWords(rows.map(r.what))}`;
      // In a Section the database keeps one of a job a person holds, whatever else it names.
      if (section && open.length > 0) return not(`${holds(open)}.`, "Already holds it");
      // Held outside any Section for the whole school, or for that Section's Class, it reaches the Section already.
      const reachesSection = section && live.find((h) => h.sectionId === null && (h.classId === null || h.classId === section.classId) && (h.subjectId === null || h.subjectId === subject?.id) && (h.classIds ?? []).length === 0 && (h.departmentIds ?? []).length === 0);
      if (reachesSection) return not(`${holds([reachesSection])}.`, "Already holds it");
      if (live.length > 0) {
        const placesOf = (h: DutyHeld): (string | null)[] => (forClasses ? [...(h.classIds ?? []), ...(h.departmentIds ?? [])] : [h.classId, h.subjectId]);
        const asked: (string | null)[] = forClasses ? [...classes.map((c) => c.id), ...departments.map((d) => d.id)] : [klass?.id ?? null, subject?.id ?? null];
        const none = (places: readonly (string | null)[]) => places.every((x) => x === null);
        if (forClasses) {
          const whole = open.find((h) => placesOf(h).length === 0);
          if (whole) return not(`${holds([whole])}.`, "Already holds it");
          const reached = new Set(open.flatMap(placesOf));
          // The rows that hold any of what was asked, named in the reply.
          const holding = open.filter((h) => placesOf(h).some((x) => asked.includes(x)));
          if (asked.length > 0 && asked.every((x) => reached.has(x))) return not(`${holds(holding)}.`, "Already holds it");
          // Some of it is held already: the rest is asked about, never given twice.
          if (holding.length > 0) {
            const name = new Map([...classes, ...departments].map((x) => [x.id, x.name] as const));
            const rest = asked.filter((x) => !reached.has(x)).map((x) => name.get(x!) ?? "");
            return not(`${holds(holding)}: ask the admin whether to give it for ${andWords(rest)} alone.`, "Already holds it");
          }
        } else {
          const wider = open.find((h) => placesOf(h).every((x, i) => x === null || x === asked[i]));
          if (wider) return not(`${holds([wider])}.`, "Already holds it");
        }
        // Nothing named while they hold it somewhere, in a Section too: which other ones, never the whole school instead (#1557).
        // The whole school can start only the day after their last one ends, so that day is named, never "end it" again.
        if (!section && none(asked)) {
          const which = forClasses ? (k.code === "leave_approver" ? "Classes or departments" : "Classes") : k.scope === "subject" ? "subject" : "Class, Section or subject";
          const ends = live.every((h) => h.to !== null) ? live.map((h) => h.to!).sort().at(-1)! : null;
          const whole = ends
            ? `give it for the whole school from ${formatDate(addDays(ends, 1))}, the day after ${live.length > 1 ? "they end" : "it ends"}`
            : `end ${live.length > 1 ? "those" : "that one"} first and give it for the whole school from the day after ${live.length > 1 ? "their" : "its"} last day`;
          return not(`${holds(live)}: ask the admin which other ${which}, or ${whole}.`, "Already holds it");
        }
      }
      const c = ResponsibilityGive.safeParse({
        code: k.code,
        responsibility: k.label,
        staffId: p.id,
        person: p.name,
        sectionId: section?.id ?? null,
        section: section?.label ?? null,
        classId: klass?.id ?? null,
        className: klass?.name ?? null,
        subjectId: subject?.id ?? null,
        subject: subject?.name ?? null,
        classIds: k.scope === "classes" ? classes.map((x) => x.id) : [],
        classNames: k.scope === "classes" ? classes.map((x) => x.name) : [],
        forClasses: k.scope === "classes",
        departmentIds: departments.map((x) => x.id),
        departmentNames: departments.map((x) => x.name),
        ...(group ? { studentGroupId: group.id, studentGroup: group.name } : {}),
        from: day,
      });
      if (!c.success) return not("This could not be put on a card.", "Nothing to propose");
      const what = heldWords(c.data);
      return card(GIVE_RESPONSIBILITY_TOOL, SETUP_DUTY_TITLES.give(p.name, what), c.data, true, `${p.name} holds ${what}`);
    },
  };

  type ListAsk = { do: "add" | "remove" | "stop" | "use_again"; responsibility: string | null };

  const changeList: RahatTool<ListAsk> = {
    name: "change_responsibility_list",
    does: "draft",
    description: [
      "Proposes, as a card, one of the Staff page's steps on the school's own list of responsibilities: add one (its name, such as Head of department), remove one nobody holds or has held, stop using one (it is no longer given, and stays on everyone who held it), or use a stopped one again.",
      "Rahat's usual responsibilities, which every school starts with, are stopped rather than removed; Class teacher is built in and is not on this list. Adding, stopping and using again can be undone; a removal cannot. It changes nothing until the admin presses Approve. Only for the school's admin.",
    ].join(" "),
    input: z.object({ do: z.enum(["add", "remove", "stop", "use_again"]), responsibility: DUTY.nullable().describe("Its name, new or on the list") }),
    async run(a) {
      const no = notTheAdmin(ctx);
      if (no) return no;
      const r = await load(null);
      if ("output" in r) return r;

      if (a.do === "add") {
        if (!a.responsibility) return not("Ask the admin what the responsibility is called, such as Head of department.", "Which name?");
        const code = codeFor(a.responsibility);
        if (squash(a.responsibility) === squash("Class teacher") || code === CLASS_TEACHER) return not("Class teacher is built into Rahat already.", "Built in");
        if (!RESPONSIBILITY_CODE.test(code)) return not("Its name needs some letters or numbers in English, such as Head of department.", "Which name?");
        const twin = r.kinds.find((k) => k.code === code || squash(k.label) === squash(a.responsibility!));
        if (twin) return not(`The school already has ${twin.label}${twin.archived ? ", not in use: use it again instead" : ""}.`, "Already there");
        const c = ResponsibilityKindAdd.safeParse({ schoolId: ctx.schoolId, label: a.responsibility });
        if (!c.success) return not("That name is too long for a responsibility.", "Too long");
        return card(ADD_RESPONSIBILITY_TOOL, SETUP_DUTY_TITLES.addKind(c.data.label), c.data, false, `add ${c.data.label}`);
      }

      const k = kindOf(r, a.responsibility);
      if ("output" in k) return k;
      const ref = { schoolId: ctx.schoolId, code: k.code, label: k.label };
      if (a.do === "remove") {
        if (k.preset) return not(`${k.label} is one of Rahat's usual responsibilities: it is stopped, not removed.`, "Stopped, not removed");
        if (r.held.some((h) => h.code === k.code)) return not(`Someone holds or has held ${k.label}, so it stays on the list: stop using it instead.`, "Held");
        const c = ResponsibilityKindRef.safeParse(ref);
        if (!c.success) return not("This could not be put on a card.", "Nothing to propose");
        return card(REMOVE_RESPONSIBILITY_TOOL, SETUP_DUTY_TITLES.removeKind(k.label), c.data, true, `remove ${k.label}`);
      }
      const inUse = a.do === "use_again";
      if (k.archived !== inUse) return not(inUse ? `${k.label} is in use already.` : `The school has stopped using ${k.label} already.`, "Already so");
      const c = ResponsibilityInUse.safeParse({ ...ref, inUse });
      if (!c.success) return not("This could not be put on a card.", "Nothing to propose");
      return card(RESPONSIBILITY_IN_USE_TOOL, SETUP_DUTY_TITLES.inUse(k.label, inUse), c.data, false, inUse ? `use ${k.label} again` : `stop using ${k.label}`);
    },
  };

  return [changeClassTeacher, changeDuty, changeList, read];
}
