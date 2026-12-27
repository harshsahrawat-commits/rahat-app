/**
 * The admin's School set-up changes for departments (the Rahat bar;
 * docs/departments.md, "Departments in the Rahat bar"): a department added, renamed,
 * switched on, or switched off with the department that takes its work
 * (for one already off, where its work goes); a person put in one from a
 * day, their place ended or removed; a head named or no longer head; the
 * access a place in Finance, Medical, Transport or Library carries ticked or unticked; and the
 * named jobs inside one: added, renamed, stopped, given and taken back.
 * Each is carried out by the Departments page's own action once the admin
 * presses Approve (./setup-departments-run.ts).
 *
 * Decision 2 of docs/rahat-bar.md: what cannot come back is said on the card
 * before the tap. Nothing about a department is deleted (a department is
 * switched off, a job stopped, a place ended), so adding a department or a
 * job has no Undo. Who is in a department and who heads it count from their
 * first day, and switching one on or off moves where work goes at once, so
 * those have no Undo either, as the Staff page's responsibilities have none;
 * the card says how to put it right. A person put in from today or later is
 * taken out again by Undo, while their place stands as the card made it; a
 * rename is changed back, an access tick put back, and a named job given is
 * taken back, unless each changed since.
 *
 * The words are the Departments page's own (app/[school]/admin/departments/copy.ts),
 * so the card says what the page says.
 *
 * Pure, so the card in the browser draws and checks an edit with the rule
 * the server checks it with.
 */

import { z } from "zod";
import { departmentsCopy } from "@/app/[school]/admin/departments/copy";
import { formatDate } from "@/lib/dates";
import { accessHasTick, DEPARTMENT_ACCESS_CODES, DEPARTMENT_JOB_MAX, DEPARTMENT_NAME_MAX, DEPARTMENT_PURPOSE_MAX, OFFICE_STOP_TOO, TICKED_ACCESS_CODES, type TickedAccessCode, usesModuleWords } from "@/lib/school/departments";
import { FIELD_LIMITS } from "@/lib/text-input";
import { andWords, wasDue } from "./setup-teaching";
import type { ChangeSpec } from "./spec";

export const ADD_DEPARTMENT_TOOL = "add_department";
export const EDIT_DEPARTMENT_TOOL = "edit_department";
export const SWITCH_DEPARTMENT_ON_TOOL = "switch_department_on";
export const SWITCH_DEPARTMENT_OFF_TOOL = "switch_department_off";
export const ADD_DEPARTMENT_MEMBER_TOOL = "add_department_member";
export const END_DEPARTMENT_MEMBER_TOOL = "end_department_member";
export const REMOVE_DEPARTMENT_MEMBER_TOOL = "remove_department_member";
export const DEPARTMENT_HEAD_TOOL = "set_department_head";
export const DEPARTMENT_ACCESS_TOOL = "set_department_access";
export const ADD_DEPARTMENT_JOB_TOOL = "add_department_job";
export const RENAME_DEPARTMENT_JOB_TOOL = "rename_department_job";
export const RETIRE_DEPARTMENT_JOB_TOOL = "retire_department_job";
export const GIVE_DEPARTMENT_JOB_TOOL = "give_department_job";
export const TAKE_BACK_DEPARTMENT_JOB_TOOL = "take_back_department_job";

const COPY = departmentsCopy();

const Id = z.guid();
const Day = z.iso.date();
const Name = (max: number) => z.string().trim().min(1).max(max);
const Department = Name(DEPARTMENT_NAME_MAX);
const Purpose = Name(DEPARTMENT_PURPOSE_MAX).nullable();
const Job = Name(DEPARTMENT_JOB_MAX);
const Person = Name(FIELD_LIMITS.fullName);
/** The access a department carries for its members (D5), by its code. */
const Access = z.enum(DEPARTMENT_ACCESS_CODES).nullable();
/** The same for a department that is switched on or off, or a tick: never the Office's, which is always on and has none. */
const Ticked = z.enum(TICKED_ACCESS_CODES);

/** What being in Finance, Medical, Transport or Library lets a person do, in the middle of a sentence, as the Departments page says it. */
const ACCESS_LETS: Record<TickedAccessCode, string> = {
  "pay.manage": "see and record every employee's salary",
  "health.manage": "see and record every child's health information",
  "transport.manage": "look after the school's buses and see every child's stop",
  "library.manage": "keep the library: give, renew and take back its books",
};
/** The same access, named as a thing. */
const ACCESS_THING: Record<TickedAccessCode, string> = {
  "pay.manage": "salaries",
  "health.manage": "health information",
  "transport.manage": "bus lists",
  "library.manage": "library books",
};

const cap = (line: string) => (line.length <= 300 ? line : `${line.slice(0, 299)}…`);

/** How to put right what the card cannot undo, in the page's words. */
export const DEPARTMENT_LINES = {
  neverDeleted: "A department is never deleted, so this can't be undone from here: rename it or leave it off.",
  switchBack: (department: string, on: boolean) =>
    on ? `To switch ${department} off again, ask Rahat or use the Departments page.` : `To switch ${department} on again, ask Rahat or use the Departments page.`,
  endedStays: "If it was a mistake, put them in it again from the next day.",
  headStays: "If it was a mistake, ask Rahat, or press Remove head on the Departments page.",
  jobNeverDeleted: "A named job is never deleted, so this can't be undone from here: if it was a mistake, stop using it.",
  jobStops: "This can't be undone from here: if it was a mistake, add a job of that name again and give it to them.",
  takeBackStays: "If it was a mistake, give it to them again.",
} as const;

// ── Departments ─────────────────────────────────────────────────────────────

export const DepartmentAdd = z.object({ schoolId: Id, name: Department, purpose: Purpose });
export type DepartmentAdd = z.infer<typeof DepartmentAdd>;

export const addDepartmentChange: ChangeSpec<DepartmentAdd> = {
  tool: ADD_DEPARTMENT_TOOL,
  title: "Add a department",
  schema: DepartmentAdd,
  lines: (d) => [
    `${d.name} joins the school's departments${d.purpose ? `: ${d.purpose}` : ""}`,
    "It starts switched off. Put someone in it, then switch it on.",
    DEPARTMENT_LINES.neverDeleted,
  ],
  fields: [
    { key: "name", label: "Name", kind: "text" },
    { key: "purpose", label: "What it is for", kind: "text", optional: true },
  ],
};

export const DepartmentEdit = z.object({
  departmentId: Id,
  name: Department,
  purpose: Purpose,
  /** Rahat's own (Finance), whose key stays whatever the school calls it. */
  rahat: z.boolean(),
  before: z.object({ name: Department, purpose: Purpose }),
});
export type DepartmentEdit = z.infer<typeof DepartmentEdit>;

export const editDepartmentChange: ChangeSpec<DepartmentEdit> = {
  tool: EDIT_DEPARTMENT_TOOL,
  title: "Rename a department",
  schema: DepartmentEdit,
  lines: (d) => [
    d.name === d.before.name ? `${d.name} keeps its name` : `${d.before.name} is called ${d.name}`,
    d.purpose ? `What it is for: ${d.purpose}` : "No line on what it is for",
    ...(d.rahat ? ["Rahat still knows it as one of its own: its work and what being in it lets a person see stay the same."] : []),
  ],
  fields: [
    { key: "name", label: "Name", kind: "text" },
    { key: "purpose", label: "What it is for", kind: "text", optional: true },
  ],
};

export const DepartmentSwitchOn = z.object({
  departmentId: Id,
  name: Department,
  /** The Office is never off, so this is false; kept for the words. */
  office: z.boolean(),
  /** Finance's salaries, Medical's health information, Transport's buses, Library's books: what being in it lets a person do once on (D5). */
  access: Ticked.nullable(),
  /** That access starts only once the school uses Rahat's transport or library. */
  accessWaits: z.boolean().optional(),
  /** Finance: salary questions go to it once it is on. */
  finance: z.boolean(),
});
export type DepartmentSwitchOn = z.infer<typeof DepartmentSwitchOn>;

export const switchDepartmentOnChange: ChangeSpec<DepartmentSwitchOn> = {
  tool: SWITCH_DEPARTMENT_ON_TOOL,
  title: "Switch a department on",
  schema: DepartmentSwitchOn,
  lines: (d) => [
    `Switch ${d.name} on`,
    COPY.work.reads(d.name, d.office),
    ...(d.access ? [`${d.accessWaits ? `Once ${usesModuleWords(d.access)}, being in ${d.name} lets` : `Being in ${d.name} also lets`} a person ${ACCESS_LETS[d.access]}, unless you untick it for them.`] : []),
    ...(d.finance ? [`A salary question ("Not received" on a payslip) goes to ${d.name} while someone in it looks after salaries.`] : []),
    DEPARTMENT_LINES.switchBack(d.name, true),
  ],
  fields: [],
};

export const DepartmentSwitchOff = z
  .object({
    departmentId: Id,
    name: Department,
    /** On when the card was made: switching it off. Off: only where its work goes changes. */
    wasOn: z.boolean(),
    toId: Id,
    /** The department that takes its work, in a sentence ("the Office", "Finance"). */
    to: Name(DEPARTMENT_NAME_MAX + 4),
    access: Ticked.nullable(),
  })
  .refine((d) => d.toId !== d.departmentId, { message: "a department's work goes to another department" });
export type DepartmentSwitchOff = z.infer<typeof DepartmentSwitchOff>;

export const switchDepartmentOffChange: ChangeSpec<DepartmentSwitchOff> = {
  tool: SWITCH_DEPARTMENT_OFF_TOOL,
  title: "Switch a department off",
  schema: DepartmentSwitchOff,
  lines: (d) =>
    d.wasOn
      ? [
          `Switch ${d.name} off`,
          `Its work goes to ${d.to} while it is off, and the messages still open with it move there.`,
          `Its people keep their places and still read what reached it before.${d.access ? ` While it is off, being in it no longer lets a person ${ACCESS_LETS[d.access]}.` : ""}`,
          DEPARTMENT_LINES.switchBack(d.name, false),
        ]
      : [`${d.name}'s work goes to ${d.to}`, `${d.name} stays off. To change it again, ask Rahat or use the Departments page.`],
  fields: [],
};

// ── Who is in a department ──────────────────────────────────────────────────

export const MemberAdd = z.object({
  departmentId: Id,
  department: Department,
  office: z.boolean(),
  isOn: z.boolean(),
  access: Access,
  /** That access starts only once the school uses Rahat's transport or library. */
  accessWaits: z.boolean().optional(),
  staffId: Id,
  person: Person,
  /** On a kind of account that signs in (#901). */
  signsIn: z.boolean(),
  /** A driver or a marshal, who signs in to their own bus only. */
  ownBus: z.boolean().optional(),
  /** The department's access was taken away from them on the Staff page, which wins over the department (D5). */
  accessTaken: z.boolean(),
  from: Day,
  /** The day the card was made. */
  today: Day,
  /** Proposed from today or later, with Undo: an edit keeps it so, since the page removes only a place that begins today or later. */
  undo: z.boolean(),
}).refine((m) => !m.undo || m.from >= m.today, { message: "a place Undo can take back begins today or later", path: ["from"] });
export type MemberAdd = z.infer<typeof MemberAdd>;

/** What a place in the department brings, in the page's words: its messages, and its access. */
function joinLines(m: MemberAdd): string[] {
  if (!m.signsIn) return [COPY.add.noSignInNote(m.person, m.department, m.ownBus)];
  return [
    m.office
      ? `In ${m.department}, they read the messages sent to the office, families' messages included.`
      : `In ${m.department}, they read the messages sent to ${m.department}.`,
    ...(m.access ? [accessHasTick(m.access) && m.accessTaken ? COPY.add.accessTakenNote(m.person, m.department, m.access) : COPY.add.accessNote(m.person, m.department, m.access, m.isOn, m.accessWaits === true)] : []),
  ];
}

export const addDepartmentMemberChange: ChangeSpec<MemberAdd> = {
  tool: ADD_DEPARTMENT_MEMBER_TOOL,
  title: "Put someone in a department",
  schema: MemberAdd,
  lines: (m) => [`${m.person} joins ${m.department} from ${formatDate(m.from)}`, ...joinLines(m)],
  fields: (m) => [{ key: "from", label: "From", kind: "date", ...(m.undo ? { hint: "Today or a later day, so Undo can take it back." } : {}) }],
};

export const MemberEnd = z
  .object({
    memberId: Id,
    department: Department,
    person: Person,
    from: Day,
    on: Day,
    /** The last day it had before, still ahead; null when it had none. */
    until: Day.nullable(),
    /** Their days as its head when the card was made; null when they hold none. Read against the last day, which Edit may change. */
    headship: z.object({ from: Day, to: Day.nullable() }).nullable(),
    /** The named jobs they hold in it, which they stop holding then. */
    jobs: z.array(Job).max(20),
    /** The Office, whose work ends with the place, except the admin's; a card made before this was asked says nothing of it. */
    office: z.boolean().optional(),
  })
  .refine((m) => m.on >= m.from, { message: "a place cannot end before it began" });
export type MemberEnd = z.infer<typeof MemberEnd>;

/** A headship still running on the last day ends with the place; one due after it never begins; one already over is not mentioned. */
function headshipLines(m: MemberEnd): string[] {
  const h = m.headship;
  if (h === null) return [];
  if (h.from > m.on) return [`Their time as its head, due from ${formatDate(h.from)}, never begins.`];
  return h.to === null || h.to > m.on ? ["Their time as its head ends with it."] : [];
}

export const endDepartmentMemberChange: ChangeSpec<MemberEnd> = {
  tool: END_DEPARTMENT_MEMBER_TOOL,
  title: "End someone's place in a department",
  schema: MemberEnd,
  lines: (m) => [
    `${m.person} leaves ${m.department} after ${formatDate(m.on)}`,
    `They have been in it since ${formatDate(m.from)}.`,
    ...(m.until ? [wasDue(m.until)] : []),
    ...headshipLines(m),
    ...(m.jobs.length > 0 ? [`They stop holding ${andWords(m.jobs)} then.`] : []),
    ...(m.office ? [`They stop admitting children then. ${OFFICE_STOP_TOO}`] : []),
    DEPARTMENT_LINES.endedStays,
  ],
  fields: [{ key: "on", label: "Last day in it", kind: "date" }],
};

export const MemberRemove = z.object({
  memberId: Id,
  department: Department,
  person: Person,
  from: Day,
  /** The place's last day when the card was made, for Approve to see it still stands. */
  to: Day.nullable(),
  /** A headship the place holds, which goes with it. */
  head: z.boolean(),
  /** The named jobs it holds, which go with it. */
  jobs: z.array(Job).max(20),
});
export type MemberRemove = z.infer<typeof MemberRemove>;

export const removeDepartmentMemberChange: ChangeSpec<MemberRemove> = {
  tool: REMOVE_DEPARTMENT_MEMBER_TOOL,
  title: "Remove someone put in a department by mistake",
  schema: MemberRemove,
  lines: (m) => [
    `Remove ${m.person} from ${m.department}`,
    `Their place, from ${formatDate(m.from)}, is taken off as if it was never there.`,
    ...(m.head ? ["Their time as its head goes with it."] : []),
    ...(m.jobs.length > 0 ? [`They no longer hold ${andWords(m.jobs)}.`] : []),
    "If it was a mistake, put them in it again.",
  ],
  fields: [],
  deletes: (m) => ({ what: `${m.person} from ${m.department}`, verb: "remove" }),
};

export const HeadSet = z
  .object({
    memberId: Id,
    department: Department,
    person: Person,
    make: z.boolean(),
    /** Make: the first day as head. No longer head: null. */
    from: Day.nullable(),
    /** No longer head: their last day as head, or null when a headship that had not begun is taken off. */
    endsOn: Day.nullable(),
  })
  .refine((h) => (h.make ? h.from !== null && h.endsOn === null : h.from === null), { message: "a head is named from a day, and ended on one" });
export type HeadSet = z.infer<typeof HeadSet>;

export const departmentHeadChange: ChangeSpec<HeadSet> = {
  tool: DEPARTMENT_HEAD_TOOL,
  title: "Name a department's head",
  schema: HeadSet,
  lines: (h) =>
    h.make
      ? [
          `${h.person} is head of ${h.department} from ${formatDate(h.from)}`,
          `The head sees every open message to ${h.department} with how long it has waited, and can hand one to someone else in it.`,
          DEPARTMENT_LINES.headStays,
        ]
      : [
          `${h.person} is no longer head of ${h.department}`,
          h.endsOn ? `Their last day as head is ${formatDate(h.endsOn)}, so someone else can be head from today.` : "Their headship begins today or later, so it is taken off as if it was never there.",
          "If it was a mistake, ask Rahat, or press Make head on the Departments page.",
        ],
  fields: [],
};

export const AccessSet = z.object({
  memberId: Id,
  department: Department,
  person: Person,
  code: Ticked,
  carries: z.boolean(),
  /** That access starts only once the school uses Rahat's transport or library. */
  accessWaits: z.boolean().optional(),
});
export type AccessSet = z.infer<typeof AccessSet>;

/** Whether the person sees what the department lets them see, now that their box is ticked or unticked: from today, or from the day the school uses Rahat's transport or library. */
const seesThrough = (a: Pick<AccessSet, "person" | "department" | "code" | "carries" | "accessWaits">) => {
  const it = `${ACCESS_THING[a.code]} through ${a.department}`;
  if (a.accessWaits) return `${a.person} ${a.carries ? "will" : "won't"} see ${it} once ${usesModuleWords(a.code)}`;
  return a.carries ? `${a.person} sees ${it} again` : `${a.person} no longer sees ${it}`;
};

export const departmentAccessChange: ChangeSpec<AccessSet> = {
  tool: DEPARTMENT_ACCESS_TOOL,
  title: "What a place in a department lets someone see",
  schema: AccessSet,
  lines: (a) =>
    a.carries
      ? [seesThrough(a), `${a.accessWaits ? "From then, being" : "Being"} in ${a.department} lets them ${ACCESS_LETS[a.code]}.`]
      : [
          seesThrough(a),
          "They still get its work. What their kind of account allows, and what the Staff page gives them, stays as it is.",
        ],
  fields: [],
};

// ── Named jobs ──────────────────────────────────────────────────────────────

export const JobAdd = z.object({ departmentId: Id, department: Department, name: Job });
export type JobAdd = z.infer<typeof JobAdd>;

export const addDepartmentJobChange: ChangeSpec<JobAdd> = {
  tool: ADD_DEPARTMENT_JOB_TOOL,
  title: "Add a named job to a department",
  schema: JobAdd,
  lines: (j) => [
    `${j.name} becomes a named job in ${j.department}`,
    "Colleagues can see who holds it. Only Rahat's own jobs, such as Payslips, change where work goes.",
    DEPARTMENT_LINES.jobNeverDeleted,
  ],
  fields: [{ key: "name", label: "Name", kind: "text" }],
};

export const JobRename = z.object({ jobId: Id, department: Department, name: Job, before: Job, rahat: z.boolean() });
export type JobRename = z.infer<typeof JobRename>;

export const renameDepartmentJobChange: ChangeSpec<JobRename> = {
  tool: RENAME_DEPARTMENT_JOB_TOOL,
  title: "Rename a named job",
  schema: JobRename,
  lines: (j) => [`${j.before} in ${j.department} is called ${j.name}`, ...(j.rahat ? ["It is still Rahat's own: Rahat sends its work to whoever holds it."] : [])],
  fields: [{ key: "name", label: "Name", kind: "text" }],
};

export const JobRetire = z.object({ jobId: Id, department: Department, name: Job, holders: z.array(Person).max(30) });
export type JobRetire = z.infer<typeof JobRetire>;

export const retireDepartmentJobChange: ChangeSpec<JobRetire> = {
  tool: RETIRE_DEPARTMENT_JOB_TOOL,
  title: "Stop using a named job",
  schema: JobRetire,
  lines: (j) => [
    `Stop using ${j.name} in ${j.department}`,
    j.holders.length === 0 ? "Nobody holds it now." : `${andWords(j.holders)} no longer ${j.holders.length === 1 ? "holds" : "hold"} it.`,
    DEPARTMENT_LINES.jobStops,
  ],
  fields: [],
};

export const JobGive = z.object({
  memberId: Id,
  jobId: Id,
  department: Department,
  job: Job,
  person: Person,
  /** Their place's first day: a place that begins later holds the job from then. */
  from: Day,
  /** On the day the card was made, so the words say "from" a later day. */
  today: Day,
  /** Rahat's Payslips: a salary question reaches its holder first. */
  payslips: z.boolean(),
});
export type JobGive = z.infer<typeof JobGive>;

export const giveDepartmentJobChange: ChangeSpec<JobGive> = {
  tool: GIVE_DEPARTMENT_JOB_TOOL,
  title: "Give someone a named job",
  schema: JobGive,
  lines: (j) => [
    j.from > j.today ? `${j.person} will hold ${j.job} in ${j.department} from ${formatDate(j.from)}` : `${j.person} holds ${j.job} in ${j.department}`,
    ...(j.payslips
      ? [`A salary question reaches whoever holds ${j.job} first, when they are the only holder at work that day and can see payslips; otherwise it waits for everyone in ${j.department}.`]
      : []),
  ],
  fields: [],
};

export const JobTakeBack = z.object({ memberId: Id, jobId: Id, department: Department, job: Job, person: Person });
export type JobTakeBack = z.infer<typeof JobTakeBack>;

export const takeBackDepartmentJobChange: ChangeSpec<JobTakeBack> = {
  tool: TAKE_BACK_DEPARTMENT_JOB_TOOL,
  title: "Take a named job back",
  schema: JobTakeBack,
  lines: (j) => [`Take ${j.job} in ${j.department} back from ${j.person}`, DEPARTMENT_LINES.takeBackStays],
  fields: [],
};

// ── Titles and summaries ───────────────────────────────────────────────────

export const SETUP_DEPARTMENT_TITLES = {
  add: (name: string) => `Add ${name} to the school's departments`,
  edit: (before: string, name: string) => (before === name ? `Change what ${name} is for` : `Rename ${before} to ${name}`),
  switchOn: (name: string) => `Switch ${name} on`,
  switchOff: (name: string, wasOn: boolean, to: string) => (wasOn ? `Switch ${name} off` : `Send ${name}'s work to ${to}`),
  addMember: (person: string, department: string) => `Put ${person} in ${department}`,
  endMember: (person: string, department: string) => `End ${person}'s place in ${department}`,
  removeMember: (person: string, department: string) => `Remove ${person} from ${department}`,
  head: (person: string, department: string, make: boolean) => (make ? `Make ${person} head of ${department}` : `${person} is no longer head of ${department}`),
  access: seesThrough,
  addJob: (job: string, department: string) => `Add ${job} to ${department}'s named jobs`,
  renameJob: (before: string, job: string) => `Rename ${before} to ${job}`,
  retireJob: (job: string) => `Stop using ${job}`,
  giveJob: (person: string, job: string) => `Give ${job} to ${person}`,
  takeBackJob: (person: string, job: string) => `Take ${job} back from ${person}`,
} as const;

export const SETUP_DEPARTMENT_SUMMARIES = {
  add: (d: DepartmentAdd) => cap(`Added ${d.name} to the school's departments, switched off`),
  edit: (d: DepartmentEdit) => cap(d.name === d.before.name ? `Changed what ${d.name} is for` : `Renamed ${d.before.name} to ${d.name}`),
  switchOn: (d: DepartmentSwitchOn) => cap(`Switched ${d.name} on`),
  switchOff: (d: DepartmentSwitchOff) => cap(d.wasOn ? `Switched ${d.name} off; its work goes to ${d.to}` : `${d.name}'s work goes to ${d.to}`),
  addMember: (m: MemberAdd) => cap(`Put ${m.person} in ${m.department} from ${formatDate(m.from)}`),
  endMember: (m: MemberEnd) => cap(`Ended ${m.person}'s place in ${m.department} on ${formatDate(m.on)}`),
  removeMember: (m: MemberRemove) => cap(`Removed ${m.person} from ${m.department}`),
  head: (h: HeadSet) => cap(h.make ? `Made ${h.person} head of ${h.department} from ${formatDate(h.from)}` : `${h.person} is no longer head of ${h.department}`),
  access: (a: AccessSet) => cap(seesThrough(a)),
  addJob: (j: JobAdd) => cap(`Added ${j.name} to ${j.department}'s named jobs`),
  renameJob: (j: JobRename) => cap(`Renamed ${j.before} in ${j.department} to ${j.name}`),
  retireJob: (j: JobRetire) => cap(`Stopped using ${j.name} in ${j.department}`),
  giveJob: (j: JobGive) => cap(`Gave ${j.job} in ${j.department} to ${j.person}`),
  takeBackJob: (j: JobTakeBack) => cap(`Took ${j.job} in ${j.department} back from ${j.person}`),
} as const;

export const SETUP_DEPARTMENT_CHANGES = [
  addDepartmentChange,
  editDepartmentChange,
  switchDepartmentOnChange,
  switchDepartmentOffChange,
  addDepartmentMemberChange,
  endDepartmentMemberChange,
  removeDepartmentMemberChange,
  departmentHeadChange,
  departmentAccessChange,
  addDepartmentJobChange,
  renameDepartmentJobChange,
  retireDepartmentJobChange,
  giveDepartmentJobChange,
  takeBackDepartmentJobChange,
] as const;
