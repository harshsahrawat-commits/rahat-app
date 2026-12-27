/**
 * Departments in the Rahat bar (docs/departments.md, "Departments in the
 * Rahat bar"): a read of the school's departments for every member
 * of staff, and the admin's School set-up of them by card.
 *
 * "Who handles payslips?" is answered for anyone on the staff, as the
 * reading in docs/departments.md says ("every member of staff can see which
 * departments exist and who is in them"): each work department with what it
 * is for, whether it is on, who is in it today, its head and its named jobs
 * with who holds each, where an off department's work goes, where the
 * person's own salary question goes (pay_finance_route(), as the payslip's
 * "Not received" asks it), and the subject departments. The admin
 * also reads each place's days, who joins later, whose access is unticked,
 * and what switching a department on needs.
 *
 * "Put Ms Kapoor in Finance from Monday" proposes the card "Put Ms Kapoor in
 * Finance", which changes nothing until the admin presses Approve
 * (lib/agent/changes/setup-departments.ts and ./setup-departments-run.ts
 * there). The tool says before any card what the database would refuse:
 * a switched-on department left with nobody who can sign in on some day
 * (firstEmptyDay(), the same walk as department_first_empty_day()), a
 * second head, the Office switched off, a place removed that began before
 * today. The database still decides when Approve is pressed.
 *
 * Every read is the Departments page's own (readDepartmentsPage), under the
 * person's own sign-in, which row-level security lets every member of the
 * school's staff read. School set-up is the admin's, as its pages are: the
 * changes tell anyone else so plainly.
 *
 * The reads are handed in, so the tests run without a database.
 */

import { z } from "zod";
import { departmentsCopy } from "@/app/[school]/admin/departments/copy";
import { readDepartmentsPage, type DepartmentMemberView, type DepartmentsPage, type DepartmentView } from "@/app/[school]/admin/departments/read";
import { formatDate } from "@/lib/dates";
import {
  accessHasTick,
  countsOn,
  DEPARTMENT_JOB_MAX,
  DEPARTMENT_NAME_MAX,
  DEPARTMENT_PURPOSE_MAX,
  firstEmptyDay,
  headshipOn,
  OFFICE_KEY,
  OFFICE_STOP_TOO,
  keptOutByKind,
  keptOutWords,
  oneOperationsWords,
  otherOperationsPlace,
  officeInWords,
  PRESET_DEPARTMENTS,
  type DepartmentAccessCode,
  type TickedAccessCode,
  usesModuleWords,
} from "@/lib/school/departments";
import { dayInWords } from "@/lib/school/dates";
import { readData } from "@/lib/supabase/read-guard";
import {
  ADD_DEPARTMENT_JOB_TOOL,
  ADD_DEPARTMENT_MEMBER_TOOL,
  ADD_DEPARTMENT_TOOL,
  AccessSet,
  DEPARTMENT_ACCESS_TOOL,
  DEPARTMENT_HEAD_TOOL,
  DepartmentAdd,
  DepartmentEdit,
  DepartmentSwitchOff,
  DepartmentSwitchOn,
  EDIT_DEPARTMENT_TOOL,
  END_DEPARTMENT_MEMBER_TOOL,
  GIVE_DEPARTMENT_JOB_TOOL,
  HeadSet,
  JobAdd,
  JobGive,
  JobRename,
  JobRetire,
  JobTakeBack,
  MemberAdd,
  MemberEnd,
  MemberRemove,
  REMOVE_DEPARTMENT_MEMBER_TOOL,
  RENAME_DEPARTMENT_JOB_TOOL,
  RETIRE_DEPARTMENT_JOB_TOOL,
  SETUP_DEPARTMENT_TITLES,
  SWITCH_DEPARTMENT_OFF_TOOL,
  SWITCH_DEPARTMENT_ON_TOOL,
  TAKE_BACK_DEPARTMENT_JOB_TOOL,
} from "../changes/setup-departments";
import { CARD_WAITING } from "../cards";
import { dayBefore } from "../changes/setup-responsibilities";
import type { StaffToolContext } from "./context";
import { card, not, notTheAdmin, squash } from "./setup";
import { personNamed } from "./setup-teaching";
import type { AnyRahatTool, RahatTool, ToolOutcome } from "./shape";

const COPY = departmentsCopy();
const E = COPY.errors;

export type DepartmentReads = {
  /** Everything School set-up's Departments page shows, for the school, today. */
  page(ctx: StaffToolContext): Promise<DepartmentsPage>;
  /**
   * Where this person's salary question goes ("Not received", D6):
   * Finance, by the school's name for it, while someone in it today besides
   * them looks after salaries; null while it goes to one person instead.
   */
  salaryRoute(ctx: StaffToolContext): Promise<{ name: string } | null>;
};

export const REAL_DEPARTMENT_READS: DepartmentReads = {
  page: (ctx) => readDepartmentsPage(ctx.db, ctx.schoolId, ctx.today),
  async salaryRoute(ctx) {
    const rows = readData(await ctx.db.rpc("pay_finance_route", { p_school: ctx.schoolId })) ?? [];
    const row = Array.isArray(rows) ? rows[0] : null;
    return row && typeof row.department_id === "string" ? { name: row.name?.trim() || "Finance" } : null;
  },
};

const NAME = z.string().trim().min(1).max(80);
const DEPARTMENT = z.string().trim().min(1).max(60);
const DATE = z.iso.date().nullable();

/** What being in Finance, Medical, Transport, Library or the Office lets a person do, as the Departments page says it. */
const ACCESS_WORDS: Record<DepartmentAccessCode, string> = {
  "pay.manage": "see and record every employee's salary",
  "health.manage": "see and record every child's health information",
  "transport.manage": "look after the school's buses and see every child's stop",
  "library.manage": "keep the library: give, renew and take back its books",
  "pupils.admit": "admit children, record a child leaving and do the rest of the office's work for every child",
};
const ACCESS_THING: Record<TickedAccessCode, string> = { "pay.manage": "salaries", "health.manage": "health information", "transport.manage": "bus lists", "library.manage": "library books" };

/** Words that only say "a department" around its name: "the Finance department", "Exam cell team". */
const FILLER = new Set(["the", "department", "departments", "dept", "team", "s"]);
const tokens = (s: string) =>
  s
    .normalize("NFC")
    .toLowerCase()
    .split(/[^\p{L}\p{M}\p{N}]+/u)
    .filter(Boolean);

/**
 * A department as the admin names it: its name whatever the case or spacing,
 * with "the" and "department" left out ("the Finance department"); one of
 * Rahat's own by the name it started with, when the school renamed it
 * ("Finance" for its "Accounts office"); or words of its name that fit one.
 */
export function departmentNamed<T extends { name: string; builtInKey: string | null }>(all: readonly T[], asked: string): T | T[] {
  const key = squash(asked);
  const exact = all.filter((d) => squash(d.name) === key);
  if (exact.length === 1) return exact[0]!;
  const words = tokens(asked).filter((w) => !FILLER.has(w));
  if (words.length === 0) return [];
  const bare = squash(words.join(" "));
  const same = all.filter((d) => squash(d.name) === bare);
  if (same.length === 1) return same[0]!;
  const presetKeys = PRESET_DEPARTMENTS.filter((p) => squash(p.name) === bare).map((p) => p.key);
  const rahats = all.filter((d) => d.builtInKey !== null && presetKeys.includes(d.builtInKey));
  if (rahats.length === 1) return rahats[0]!;
  const fits = all.filter((d) => {
    const own = tokens(d.name);
    return words.every((w) => own.includes(w));
  });
  return fits.length === 1 ? fits[0]! : fits;
}

/** A day in words for the model: "1 Dec 2026". */
const day = (iso: string | null) => formatDate(iso);

export function setupDepartmentTools(ctx: StaffToolContext, reads: DepartmentReads = REAL_DEPARTMENT_READS): AnyRahatTool[] {
  const today = ctx.today;

  /** The Office, in a sentence, in the school's name for it. */
  const officeOf = (page: DepartmentsPage) => officeInWords(page.departments.find((d) => d.builtInKey === OFFICE_KEY)?.name ?? null);
  /** Where an off department's work goes, in a sentence. */
  const goesTo = (page: DepartmentsPage, d: DepartmentView) => (d.workGoesTo === null || d.workGoesTo.office ? officeOf(page) : d.workGoesTo.name);
  /** A place that holds today: what everyone but the admin is shown. */
  const placeHere = (m: DepartmentMemberView) => countsOn(m, today);

  /** What is true of a person's place in a department, as short facts for the model. */
  function placeFacts(d: DepartmentView, m: DepartmentMemberView): string[] {
    const facts: string[] = [];
    if (m.isHead) facts.push("head");
    else if (m.head && m.head.from > today) facts.push(`head from ${day(m.head.from)}`);
    if (m.jobs.length > 0) facts.push(m.jobs.map((j) => j.name).join(", "));
    if (!m.signsIn) facts.push(`${m.ownBus ? "signs in to their own bus only" : "can't sign in"}, so doesn't see its work`);
    if (ctx.who.admin) {
      if (m.from > today) facts.push(`joins it ${day(m.from)}`);
      else facts.push(`since ${day(m.from)}`);
      if (m.to !== null) facts.push(`last day in it ${day(m.to)}`);
      if (m.leftOn !== null && (m.to === null || m.leftOn < m.to)) facts.push(`last day at the school ${day(m.leftOn)}`);
      if (d.access && accessHasTick(d.access) && m.accessTaken) facts.push(`${ACCESS_THING[d.access]} taken away on their Staff page`);
      else if (d.access && accessHasTick(d.access) && !m.carriesAccess) facts.push(`no ${ACCESS_THING[d.access]} through ${d.name}`);
    }
    return facts;
  }
  /** A person in a department, in words for the model: "Ms Kapoor (head; Payslips)". */
  function placeWords(d: DepartmentView, m: DepartmentMemberView): string {
    const facts = placeFacts(d, m);
    return facts.length > 0 ? `${m.name} (${facts.join("; ")})` : m.name;
  }

  /**
   * What a place in Finance, Medical, Transport, Library or the Office gives, in words for the model. The Office's has no
   * tick: everyone in it has it, whatever the Staff page took away (Harsh, 26 December 2026). Whose access is unticked is the
   * admin's to read (placeFacts), so everyone else is told the exception without the names, and not to
   * say whether a named person has it (the walkthrough of #976 heard "it lets both of them see
   * salaries" from the principal's question).
   */
  function accessRule(d: DepartmentView, access: DepartmentAccessCode): string {
    if (!accessHasTick(access)) return `${ACCESS_WORDS[access]}: everyone in it, whatever their Staff page took away; to stop someone, end their place in it. ${OFFICE_STOP_TOO}`;
    const first = [...(d.isOn ? [] : ["it is switched on"]), ...(d.accessWaits ? [`${usesModuleWords(access)}, which it does not yet`] : [])];
    const when = first.length === 0 ? "" : `, once ${first.join(" and ")}`;
    const whose = ctx.who.admin ? " (shown on their place)" : "; only the admin sees whose, so do not say whether a particular person in it has it";
    return `${ACCESS_WORDS[access]}${when}, except for anyone the admin unticks it for${whose}`;
  }

  /** One work department, as the person may read it. */
  function departmentWords(page: DepartmentsPage, d: DepartmentView) {
    const shown = ctx.who.admin ? d.members : d.members.filter(placeHere);
    const head = d.members.find((m) => m.isHead) ?? null;
    return {
      name: d.name,
      ...(d.purpose ? { for: d.purpose } : {}),
      ...(d.builtInKey === OFFICE_KEY ? { alwaysOn: true } : {}),
      on: d.isOn,
      ...(d.isOn ? {} : { workGoesTo: goesTo(page, d) }),
      ...(d.isOn || shown.length > 0 ? { head: head ? head.name : "nobody", people: shown.length > 0 ? shown.map((m) => placeWords(d, m)) : ["nobody yet"] } : {}),
      ...(d.jobs.length > 0 ? { namedJobs: d.jobs.map((j) => `${j.name}: ${j.holders.length > 0 ? j.holders.join(", ") : "nobody holds it"}${j.rahat ? " (Rahat's own: work reaches its holder first)" : ""}`) } : {}),
      ...(d.access ? { beingInItLets: accessRule(d, d.access) } : {}),
      ...(ctx.who.admin && !d.isOn ? { switchOn: d.firstEmptyDay === null ? "can be switched on" : `nobody who can sign in is in it from ${day(d.firstEmptyDay)}: put someone in it for that day first` } : {}),
      ...(ctx.who.admin && d.earlier.length > 0 ? { earlierMembers: d.earlier.length } : {}),
    };
  }

  /** Where the person's salary question goes, in words; a failed read leaves the line out. */
  async function salaryWords(page: DepartmentsPage): Promise<{ salaryQuestions: string } | Record<string, never>> {
    try {
      const route = await reads.salaryRoute(ctx);
      const finance = page.departments.find((d) => d.builtInKey === "finance") ?? null;
      // pay_finance_route() gives nothing while Finance is off, or while nobody in it besides this person can see payslips.
      const why = finance === null ? "While the school has no Finance department" : finance.isOn ? `While nobody in ${finance.name} besides this person can see payslips` : `While ${finance.name} is switched off`;
      return {
        salaryQuestions: route
          ? `"Not received" on this person's payslip goes to ${route.name}: to whoever holds Payslips there first, when they are the only holder at work that day and can see payslips; otherwise it waits for everyone in ${route.name}, and whoever opens it first is handling it.`
          : `${why}, "Not received" on their payslip goes to one person who looks after salaries; the payslip names them before anything is sent.`,
      };
    } catch {
      return {};
    }
  }

  const read: RahatTool<{ department: string | null; person: string | null }> = {
    name: "school_departments",
    does: "read",
    description: [
      "The school's departments as School set-up's Departments page holds them, for any member of staff: each work department (the Office, Finance, HR, Medical and the rest, by the school's own names, and the school's own) with what it is for, whether it is switched on, who is in it today, its head, and its named jobs with who holds each (who handles payslips: whoever holds Payslips in Finance); where an off department's work goes; where this person's own salary question goes; and the subject departments, each subject's Head of department.",
      "department: one department by name, a work department or a subject (with who teaches the subject this session); person: the departments a person is in. For the school's admin, also each place's days, who joins later, whose access through Finance, Medical, Transport or Library is unticked, and what switching an off department on needs.",
    ].join(" "),
    input: z.object({
      department: DEPARTMENT.nullable().describe('A department or subject by name ("Finance", "the Office", "Science"), or null for all'),
      person: NAME.nullable().describe("A person's name, or null"),
    }),
    async run(a) {
      const page = await reads.page(ctx);

      if (a.person) {
        const everyone = [...new Map([...page.staff.map((p) => [p.id, p.name] as const), ...page.departments.flatMap((d) => d.members.map((m) => [m.staffId, m.name] as const))]).entries()].map(([id, name]) => ({ id, name }));
        const p = personNamed(everyone, a.person);
        if (Array.isArray(p)) {
          return p.length > 1
            ? { output: { several: `More than one person on the staff fits "${a.person}": ask which.`, people: p.slice(0, 10).map((x) => x.name) }, line: "Which person?" }
            : { output: { notFound: `No one on the staff is called "${a.person}".` }, line: "Who?" };
        }
        const theirs = page.departments.flatMap((d) => d.members.filter((m) => m.staffId === p.id && (ctx.who.admin || placeHere(m))).map((m) => ({ d, m })));
        const heads = page.subjects.filter((s) => s.heads.includes(p.name)).map((s) => `${s.subject} (Head of department)`);
        const teaches = page.subjects.filter((s) => s.members.includes(p.name)).map((s) => s.subject);
        return {
          output: {
            person: p.name,
            workDepartments: theirs.length > 0 ? theirs.map(({ d, m }) => `${d.name}${d.isOn ? "" : " (switched off)"}: ${placeFacts(d, m).join("; ") || "member"}`) : ["none"],
            // The same rule as the department's own answer, so "can she see salaries?" meets the exception too.
            ...(theirs.some(({ d }) => d.access) ? { beingInItLets: theirs.flatMap(({ d }) => (d.access ? [`${d.name}: ${accessRule(d, d.access)}`] : [])) } : {}),
            ...(heads.length + teaches.length > 0 ? { subjectDepartments: [...heads, ...teaches.filter((s) => !heads.some((h) => h.startsWith(`${s} (`)))] } : {}),
          },
          line: `${p.name}: ${theirs.length} departments`,
        };
      }

      if (a.department) {
        const found = departmentNamed(page.departments, a.department);
        if (!Array.isArray(found)) {
          const more = found.builtInKey === "finance" ? await salaryWords(page) : {};
          return { output: { department: departmentWords(page, found), ...more }, line: found.name };
        }
        if (found.length > 1) return { output: { several: `More than one department fits "${a.department}": ask which.`, departments: found.map((d) => d.name) }, line: "Which department?" };
        const subject = page.subjects.find((s) => squash(s.subject) === squash(a.department!.replace(/\b(the|department|dept)\b/gi, "")));
        if (subject) {
          return {
            output: {
              subjectDepartment: subject.subject,
              heads: subject.heads.length > 0 ? subject.heads : ["no Head of department"],
              teachingIt: subject.members.length > 0 ? subject.members : ["nobody else this session"],
              note: "A subject department fills itself: whoever teaches the subject this session, and whoever holds Head of department for it.",
            },
            line: subject.subject,
          };
        }
        return {
          output: {
            notFound: `No department called "${a.department}".`,
            departments: page.departments.map((d) => d.name),
            subjectDepartments: page.subjects.map((s) => s.subject),
          },
          line: "Which department?",
        };
      }

      const on = page.departments.filter((d) => d.isOn).length;
      return {
        output: {
          departments: page.departments.map((d) => departmentWords(page, d)),
          ...(await salaryWords(page)),
          subjectDepartments: page.subjects.map((s) => `${s.subject}: ${s.heads.length > 0 ? `head ${s.heads.join(", ")}` : "no Head of department"}`),
        },
        line: `${on} of ${page.departments.length} departments on`,
      };
    },
  };

  // ── The admin's changes ──────────────────────────────────────────────────

  /** One of the school's work departments, by name, or why not. */
  function departmentOf(page: DepartmentsPage, asked: string | null): DepartmentView | ToolOutcome {
    const list = { departments: page.departments.map((d) => `${d.name} (${d.isOn ? "on" : "off"})`) };
    if (!asked) return { output: { notFound: "Ask the admin which department.", ...list }, line: "Which department?" };
    const found = departmentNamed(page.departments, asked);
    if (!Array.isArray(found)) return found;
    if (found.length > 1) return { output: { several: `More than one department fits "${asked}": ask the admin which.`, departments: found.map((d) => d.name) }, line: "Which department?" };
    const subject = page.subjects.some((s) => squash(s.subject) === squash(asked));
    return {
      output: {
        notFound: subject
          ? `${asked} is a subject department: it fills itself from who teaches the subject. Change who teaches what, or give Head of department on the Staff page.`
          : `The school has no department called "${asked}".`,
        ...list,
      },
      line: "Which department?",
    };
  }

  /** A place in the department today or later, by the person's name; or why not. */
  function placeOf(d: DepartmentView, asked: string | null): DepartmentMemberView | ToolOutcome {
    if (!asked) return { output: { notFound: "Ask the admin who.", people: d.members.map((m) => m.name) }, line: "Who?" };
    const found = personNamed(d.members, asked);
    if (!Array.isArray(found)) {
      // Two places of the same person (one now, one later): the one that holds today, else the first to start.
      const theirs = d.members.filter((m) => m.staffId === found.staffId);
      return theirs.find((m) => m.from <= today) ?? theirs[0]!;
    }
    const people = [...new Set(found.map((m) => m.staffId))];
    if (people.length === 1) return found.find((m) => m.from <= today) ?? found[0]!;
    return found.length > 1
      ? { output: { several: `More than one person in ${d.name} fits "${asked}": ask the admin which.`, people: found.map((m) => m.name) }, line: "Which person?" }
      : { output: { notFound: `Nobody called "${asked}" is in ${d.name} today or later.`, people: d.members.map((m) => m.name) }, line: "Who?" };
  }

  /**
   * What the database would answer: the first day from today a switched-on
   * department would have nobody in it who can sign in, if this place ended
   * on `endsOn` (or were removed, with null); null when it stays staffed.
   */
  function emptyAfter(d: DepartmentView, place: DepartmentMemberView, endsOn: string | null): string | null {
    if (!d.isOn) return null;
    const rest = d.members.flatMap((m) => (m.id !== place.id ? [m] : endsOn === null ? [] : [{ ...m, to: endsOn }]));
    return firstEmptyDay(rest, today);
  }
  const emptyRefusal = (d: DepartmentView, from: string) => {
    const words = dayInWords(from) ?? from;
    return d.builtInKey === OFFICE_KEY ? E.officeWouldBeEmpty(d.name, words) : E.wouldBeEmpty(d.name, words);
  };

  type DepartmentAsk = { do: "add" | "rename" | "switch_on" | "switch_off"; department: string | null; name: string | null; purpose: string | null; workGoesTo: string | null };

  const changeDepartment: RahatTool<DepartmentAsk> = {
    name: "change_department",
    does: "draft",
    description: [
      "Proposes, as a card, one of the Departments page's steps on the school's work departments: add one of the school's own (its name and what it is for; it starts switched off); rename one or change what it is for; switch one on (only once someone who can sign in is in it for every day ahead); or switch one off, naming the switched-on department that takes its work while it is off (for one already off, this changes where its work goes).",
      "The Office is always on. A department is never deleted. Rahat's own keep what they do whatever the school calls them. Only a rename can be undone. It changes nothing until the admin presses Approve. Only for the school's admin.",
    ].join(" "),
    input: z.object({
      do: z.enum(["add", "rename", "switch_on", "switch_off"]),
      department: DEPARTMENT.nullable().describe("The existing department's name, for rename, switch_on and switch_off"),
      name: z.string().trim().min(1).max(DEPARTMENT_NAME_MAX).nullable().describe("The new name, for add and rename"),
      purpose: z.string().trim().min(1).max(DEPARTMENT_PURPOSE_MAX).nullable().describe("What it is for, in a line, or null"),
      workGoesTo: DEPARTMENT.nullable().describe("For switch_off: the switched-on department that takes its work"),
    }),
    async run(a) {
      const no = notTheAdmin(ctx);
      if (no) return no;
      const page = await reads.page(ctx);

      if (a.do === "add") {
        if (!a.name) return not("Ask the admin what the department is called.", "Which name?");
        const twin = page.departments.find((d) => squash(d.name) === squash(a.name!));
        if (twin) return not(`The school already has ${twin.name}${twin.isOn ? "" : ", switched off: switch it on instead"}.`, "Already there");
        const c = DepartmentAdd.safeParse({ schoolId: ctx.schoolId, name: a.name, purpose: a.purpose });
        if (!c.success) return not("That name is too long for a department.", "Too long");
        return card(ADD_DEPARTMENT_TOOL, SETUP_DEPARTMENT_TITLES.add(c.data.name), c.data, true, `add ${c.data.name}`);
      }

      const d = departmentOf(page, a.department);
      if ("output" in d) return d;

      if (a.do === "rename") {
        const name = a.name ?? d.name;
        const purpose = a.purpose ?? d.purpose;
        if (name === d.name && purpose === d.purpose) return not("Ask the admin what the new name, or what it is for, should be.", "Nothing to change");
        if (name !== d.name && page.departments.some((x) => x.id !== d.id && squash(x.name) === squash(name))) return not(E.nameTaken, "Name taken");
        const c = DepartmentEdit.safeParse({ departmentId: d.id, name, purpose, rahat: d.builtInKey !== null, before: { name: d.name, purpose: d.purpose } });
        if (!c.success) return not("That name is too long for a department.", "Too long");
        return card(EDIT_DEPARTMENT_TOOL, SETUP_DEPARTMENT_TITLES.edit(d.name, name), c.data, false, `rename ${d.name}`);
      }

      if (a.do === "switch_on") {
        if (d.isOn) return not(`${d.name} is on already.`, "On already");
        if (d.firstEmptyDay !== null) {
          const signIn = d.members.some((m) => !m.signsIn);
          const words = dayInWords(d.firstEmptyDay) ?? d.firstEmptyDay;
          return not(
            d.members.length === 0
              ? `${COPY.switching.needsSomeone} Nobody is in ${d.name} yet.`
              : signIn
                ? COPY.switching.gapSignIn(words)
                : COPY.switching.gap(words),
            "Can't switch on yet",
          );
        }
        const c = DepartmentSwitchOn.safeParse({ departmentId: d.id, name: d.name, office: d.builtInKey === OFFICE_KEY, access: d.access, ...(d.accessWaits ? { accessWaits: true } : {}), finance: d.builtInKey === "finance" });
        if (!c.success) return not("This could not be put on a card.", "Nothing to propose");
        return card(SWITCH_DEPARTMENT_ON_TOOL, SETUP_DEPARTMENT_TITLES.switchOn(d.name), c.data, true, `switch ${d.name} on`);
      }

      // switch_off: switching it off, or for one already off, where its work goes.
      if (d.builtInKey === OFFICE_KEY) return not(E.officeStaysOn(d.name), "Always on");
      const takers = page.departments.filter((x) => x.isOn && x.id !== d.id);
      if (takers.length === 0) return not(COPY.switching.noneOn, "Nowhere for its work");
      if (!a.workGoesTo) return { output: { notProposed: `Ask the admin which switched-on department takes the work of ${d.name}.`, switchedOn: takers.map((x) => x.name) }, line: "Where does its work go?" };
      const to = departmentNamed(takers, a.workGoesTo);
      if (Array.isArray(to)) return { output: { notProposed: `${E.workGoesWhere} "${a.workGoesTo}" is not one that is on.`, switchedOn: takers.map((x) => x.name) }, line: "Where does its work go?" };
      if (d.isOn && page.departments.some((x) => !x.isOn && x.workGoesTo?.id === d.id)) return not(E.takesWork, "Another's work comes here");
      // An off department with no department named sends its work to the Office.
      const goesNow = d.workGoesTo?.id ?? page.departments.find((x) => x.builtInKey === OFFICE_KEY)?.id ?? null;
      if (!d.isOn && goesNow === to.id) return not(`The work of ${d.name} goes to ${to.builtInKey === OFFICE_KEY ? officeInWords(to.name) : to.name} already.`, "Already so");
      const c = DepartmentSwitchOff.safeParse({ departmentId: d.id, name: d.name, wasOn: d.isOn, toId: to.id, to: to.builtInKey === OFFICE_KEY ? officeInWords(to.name) : to.name, access: d.accessWaits ? null : d.access });
      if (!c.success) return not("This could not be put on a card.", "Nothing to propose");
      return card(SWITCH_DEPARTMENT_OFF_TOOL, SETUP_DEPARTMENT_TITLES.switchOff(d.name, d.isOn, c.data.to), c.data, true, d.isOn ? `switch ${d.name} off` : `send the work of ${d.name} to ${to.name}`);
    },
  };

  type MemberAsk = { do: "add" | "end" | "remove" | "make_head" | "end_head" | "untick_access" | "tick_access"; department: string | null; person: string | null; on: string | null };

  const changeMember: RahatTool<MemberAsk> = {
    name: "change_department_member",
    does: "draft",
    description: [
      "Proposes, as a card, one of the Departments page's steps on who is in a work department: add puts a member of staff in it from a day (on; today when null); end ends their place on its last day (on); remove takes off a place put in by mistake that begins today or later; make_head names them its head from today (or from their place's first day, when later), one head at a time; end_head ends their headship; untick_access and tick_access, in Finance, Medical, Transport or Library only, stop or start their place letting them see the department's records (salaries, children's health information, the buses with every child's stop, the library's books) while they still get its work.",
      `A department that is switched on always has someone in it who can sign in on every day ahead, so ending or removing the last such place is refused. Being in Finance lets a person see and record every employee's salary, and Medical every child's health information, unless unticked; everyone in the Office admits children and records a child leaving, with nothing to untick, so to stop someone end their place in it. ${OFFICE_STOP_TOO} A person is in only one of the Office, Finance, HR and IT at a time, a teacher in none of them and the admin in the Office alone; anyone may be in any other department. Only a person put in from today or later, and an access tick, can be undone. It changes nothing until the admin presses Approve. Only for the school's admin.`,
    ].join(" "),
    input: z.object({
      do: z.enum(["add", "end", "remove", "make_head", "end_head", "untick_access", "tick_access"]),
      department: DEPARTMENT.nullable(),
      person: NAME.nullable(),
      on: DATE.describe("YYYY-MM-DD: the first day for add, the last day for end; null for today"),
    }),
    async run(a) {
      const no = notTheAdmin(ctx);
      if (no) return no;
      const page = await reads.page(ctx);
      const d = departmentOf(page, a.department);
      if ("output" in d) return d;
      const when = a.on ?? today;

      if (a.do === "add") {
        if (!a.person) return not("Ask the admin who.", "Who?");
        const found = personNamed(page.staff, a.person);
        if (Array.isArray(found)) {
          return found.length > 1
            ? { output: { several: `More than one person on the staff fits "${a.person}": ask the admin which.`, people: found.slice(0, 10).map((p) => p.name) }, line: "Which person?" }
            : { output: { notFound: `No one still at the school is called "${a.person}".` }, line: "Who?" };
        }
        const twice = d.members.find((m) => m.staffId === found.id && (m.to === null || m.to >= when));
        if (twice) return not(`${found.name} is in ${d.name} already${twice.from > today ? `, from ${day(twice.from)}` : ""}.`, "In it already");
        const kind = keptOutByKind(found.role, d.builtInKey);
        if (kind !== null) return not(keptOutWords(kind), "Not in this one");
        const other = otherOperationsPlace(found.operations, { id: d.id, key: d.builtInKey }, when);
        if (other !== null) return not(oneOperationsWords(found.name, other, other.from > today ? other.from : null, other.to), "In another already");
        const c = MemberAdd.safeParse({
          departmentId: d.id,
          department: d.name,
          office: d.builtInKey === OFFICE_KEY,
          isOn: d.isOn,
          access: d.access,
          ...(d.accessWaits ? { accessWaits: true } : {}),
          staffId: found.id,
          person: found.name,
          signsIn: found.signsIn,
          ...(found.ownBus ? { ownBus: true } : {}),
          accessTaken: d.access !== null && found.takenAway.includes(d.access),
          from: when,
          today,
          undo: when >= today,
        });
        if (!c.success) return not("This could not be put on a card.", "Nothing to propose");
        // The page removes only a place that begins today or later, so one from an earlier day has no Undo.
        return card(ADD_DEPARTMENT_MEMBER_TOOL, SETUP_DEPARTMENT_TITLES.addMember(found.name, d.name), c.data, when < today, `put ${found.name} in ${d.name}`);
      }

      const m = placeOf(d, a.person);
      if ("output" in m) return m;

      if (a.do === "end") {
        if (m.to !== null && m.to <= when) return not(`${m.name}'s place in ${d.name} already ends on ${day(m.to)}.`, "Already ending");
        if (when < m.from) return not(E.endBeforeStart, "Before it began");
        const empty = emptyAfter(d, m, when);
        if (empty !== null) return not(emptyRefusal(d, empty), "Would leave it empty");
        // The headship's days go on the card, which reads them against the last day as Edit leaves it.
        const c = MemberEnd.safeParse({ memberId: m.id, department: d.name, person: m.name, from: m.from, on: when, until: m.to, headship: m.head, jobs: m.jobs.map((j) => j.name), office: d.builtInKey === OFFICE_KEY && page.staff.find((s) => s.id === m.staffId)?.role !== "admin" });
        if (!c.success) return not("This could not be put on a card.", "Nothing to propose");
        return card(END_DEPARTMENT_MEMBER_TOOL, SETUP_DEPARTMENT_TITLES.endMember(m.name, d.name), c.data, true, `end ${m.name}'s place in ${d.name}`);
      }

      if (a.do === "remove") {
        if (m.from < today) return not(E.startedAlready, "Began already");
        const empty = emptyAfter(d, m, null);
        if (empty !== null) return not(emptyRefusal(d, empty), "Would leave it empty");
        const c = MemberRemove.safeParse({ memberId: m.id, department: d.name, person: m.name, from: m.from, to: m.to, head: m.head !== null, jobs: m.jobs.map((j) => j.name) });
        if (!c.success) return not("This could not be put on a card.", "Nothing to propose");
        return card(REMOVE_DEPARTMENT_MEMBER_TOOL, SETUP_DEPARTMENT_TITLES.removeMember(m.name, d.name), c.data, true, `remove ${m.name} from ${d.name}`);
      }

      if (a.do === "make_head" || a.do === "end_head") {
        const state = (x: DepartmentMemberView) => headshipOn({ to: x.to, isHead: x.head !== null, headFrom: x.head?.from ?? null, headTo: x.head?.to ?? null }, today);
        const mine = state(m);
        if (a.do === "make_head") {
          if (mine === "now" || mine === "later") return not(`${m.name} is head of ${d.name} already${mine === "later" ? `, from ${day(m.head!.from)}` : ""}.`, "Head already");
          const other = d.members.find((x) => x.id !== m.id && (state(x) === "now" || state(x) === "later"));
          if (other) return not(`${other.name} is head of ${d.name}. ${E.headTaken}`, "Someone else is head");
          const from = m.from > today ? m.from : today;
          if (m.to !== null && m.to < from) return not(E.placeEnded, "Place ended");
          const c = HeadSet.safeParse({ memberId: m.id, department: d.name, person: m.name, make: true, from, endsOn: null });
          if (!c.success) return not("This could not be put on a card.", "Nothing to propose");
          return card(DEPARTMENT_HEAD_TOOL, SETUP_DEPARTMENT_TITLES.head(m.name, d.name, true), c.data, true, `make ${m.name} head of ${d.name}`);
        }
        if (mine !== "now" && mine !== "later") return not(`${m.name} is not head of ${d.name}.`, "Not head");
        // As the page's No longer head: one that began before today ends yesterday; one not yet begun is taken off.
        const endsOn = m.head!.from < today ? dayBefore(today) : null;
        const c = HeadSet.safeParse({ memberId: m.id, department: d.name, person: m.name, make: false, from: null, endsOn });
        if (!c.success) return not("This could not be put on a card.", "Nothing to propose");
        return card(DEPARTMENT_HEAD_TOOL, SETUP_DEPARTMENT_TITLES.head(m.name, d.name, false), c.data, true, `${m.name} no longer head of ${d.name}`);
      }

      // untick_access or tick_access
      if (d.access === null) return not(E.noAccess, "No access to untick");
      if (!accessHasTick(d.access)) return not(E.officeNoTick(d.name), "Nothing to untick");
      const carries = a.do === "tick_access";
      if (m.carriesAccess === carries && carries && d.accessWaits) return not(`${m.name}'s place in ${d.name} is ticked already: they will see ${ACCESS_THING[d.access]} once ${usesModuleWords(d.access)}.`, "Already so");
      if (m.carriesAccess === carries) return not(carries ? `${m.name}'s place in ${d.name} lets them see ${ACCESS_THING[d.access]} already.` : `${m.name}'s place in ${d.name} doesn't let them see ${ACCESS_THING[d.access]} already.`, "Already so");
      const c = AccessSet.safeParse({ memberId: m.id, department: d.name, person: m.name, code: d.access, carries, ...(d.accessWaits ? { accessWaits: true } : {}) });
      if (!c.success) return not("This could not be put on a card.", "Nothing to propose");
      const title = SETUP_DEPARTMENT_TITLES.access(c.data);
      const proposed = card(DEPARTMENT_ACCESS_TOOL, title, c.data, false, `${carries ? "tick" : "untick"} ${m.name}'s ${ACCESS_THING[d.access]} in ${d.name}`);
      // Ticking it back does not undo the Staff page: a right taken away there still wins.
      return carries && m.accessTaken
        ? { ...proposed, output: { waiting: CARD_WAITING, card: title, note: `The Staff page took ${ACCESS_THING[d.access]} away from ${m.name}, which still wins after this: tell the admin.` } }
        : proposed;
    },
  };

  type JobAsk = { do: "add" | "rename" | "stop" | "give" | "take_back"; department: string | null; job: string | null; name: string | null; person: string | null };

  const changeJob: RahatTool<JobAsk> = {
    name: "change_department_job",
    does: "draft",
    description: [
      "Proposes, as a card, one of the Departments page's steps on a work department's named jobs: add a job of the school's own (a label colleagues can see, such as Fee receipts), rename one, stop using one of the school's own (whoever holds it no longer does), give a job to someone in the department, or take it back.",
      "Rahat's own job, Payslips in Finance, is always in use: a salary question reaches whoever holds it first. Only a rename and a job given can be undone. It changes nothing until the admin presses Approve. Only for the school's admin.",
    ].join(" "),
    input: z.object({
      do: z.enum(["add", "rename", "stop", "give", "take_back"]),
      department: DEPARTMENT.nullable(),
      job: z.string().trim().min(1).max(60).nullable().describe("The job's name as the department has it, for rename, stop, give and take_back"),
      name: z.string().trim().min(1).max(DEPARTMENT_JOB_MAX).nullable().describe("The new name, for add and rename"),
      person: NAME.nullable().describe("Someone in the department, for give and take_back"),
    }),
    async run(a) {
      const no = notTheAdmin(ctx);
      if (no) return no;
      const page = await reads.page(ctx);
      const d = departmentOf(page, a.department);
      if ("output" in d) return d;

      if (a.do === "add") {
        if (!a.name) return not("Ask the admin what the job is called, such as Fee receipts.", "Which name?");
        if (d.jobs.some((j) => squash(j.name) === squash(a.name!))) return not(E.jobTaken, "Already there");
        const c = JobAdd.safeParse({ departmentId: d.id, department: d.name, name: a.name });
        if (!c.success) return not(E.jobTooLong, "Too long");
        return card(ADD_DEPARTMENT_JOB_TOOL, SETUP_DEPARTMENT_TITLES.addJob(c.data.name, d.name), c.data, true, `add ${c.data.name} to ${d.name}`);
      }

      const jobs = { namedJobs: d.jobs.map((j) => j.name) };
      if (!a.job) return { output: { notFound: "Ask the admin which job.", ...jobs }, line: "Which job?" };
      const job = d.jobs.find((j) => squash(j.name) === squash(a.job!));
      if (!job) return { output: { notFound: `${d.name} has no named job called "${a.job}".`, ...jobs }, line: "Which job?" };

      if (a.do === "rename") {
        if (!a.name || a.name === job.name) return not("Ask the admin what the job's new name is.", "Which name?");
        if (d.jobs.some((j) => j.id !== job.id && squash(j.name) === squash(a.name!))) return not(E.jobTaken, "Name taken");
        const c = JobRename.safeParse({ jobId: job.id, department: d.name, name: a.name, before: job.name, rahat: job.rahat });
        if (!c.success) return not(E.jobTooLong, "Too long");
        return card(RENAME_DEPARTMENT_JOB_TOOL, SETUP_DEPARTMENT_TITLES.renameJob(job.name, c.data.name), c.data, false, `rename ${job.name}`);
      }

      if (a.do === "stop") {
        if (job.rahat) return not(E.jobRahat, "Rahat's own");
        const c = JobRetire.safeParse({ jobId: job.id, department: d.name, name: job.name, holders: job.holders });
        if (!c.success) return not("This could not be put on a card.", "Nothing to propose");
        return card(RETIRE_DEPARTMENT_JOB_TOOL, SETUP_DEPARTMENT_TITLES.retireJob(job.name), c.data, true, `stop using ${job.name}`);
      }

      const m = placeOf(d, a.person);
      if ("output" in m) return m;
      const holds = m.jobs.some((j) => j.id === job.id);
      if (a.do === "give") {
        if (holds) return not(E.jobHeld, "Holds it already");
        const c = JobGive.safeParse({ memberId: m.id, jobId: job.id, department: d.name, job: job.name, person: m.name, from: m.from, today, payslips: job.rahat });
        if (!c.success) return not("This could not be put on a card.", "Nothing to propose");
        return card(GIVE_DEPARTMENT_JOB_TOOL, SETUP_DEPARTMENT_TITLES.giveJob(m.name, job.name), c.data, false, `give ${job.name} to ${m.name}`);
      }
      if (!holds) return not(`${m.name} doesn't hold ${job.name}.`, "Doesn't hold it");
      const c = JobTakeBack.safeParse({ memberId: m.id, jobId: job.id, department: d.name, job: job.name, person: m.name });
      if (!c.success) return not("This could not be put on a card.", "Nothing to propose");
      return card(TAKE_BACK_DEPARTMENT_JOB_TOOL, SETUP_DEPARTMENT_TITLES.takeBackJob(m.name, job.name), c.data, true, `take ${job.name} back from ${m.name}`);
    },
  };

  return [changeDepartment, changeMember, changeJob, read];
}
