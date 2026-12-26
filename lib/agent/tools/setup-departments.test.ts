import { describe, expect, it, vi } from "vitest";
import type { DepartmentMemberView, DepartmentsPage, DepartmentView } from "@/app/[school]/admin/departments/read";
import { CARD_WAITING } from "../cards";
import type { ServerSupabase, StaffToolContext } from "./context";
import { departmentNamed, setupDepartmentTools, type DepartmentReads } from "./setup-departments";
import type { AnyRahatTool } from "./shape";

/** Departments in the Rahat bar (docs/departments.md, "Departments in the Rahat bar"): the read for everyone, and the admin's cards with what the database would refuse said first. */

const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const TODAY = "2026-11-22";
const ctx = (admin: boolean): StaffToolContext => ({ db: {} as ServerSupabase, userId: "u", schoolId: uid(1), slug: "dev-school", today: TODAY, sections: async () => [], who: { admin, codes: [] } });

const place = (over: Partial<DepartmentMemberView>): DepartmentMemberView => ({
  id: uid(100),
  staffId: uid(200),
  name: "",
  from: "2026-04-01",
  to: null,
  head: null,
  isHead: false,
  joinedOn: "2026-04-01",
  leftOn: null,
  signsIn: true,
  jobs: [],
  carriesAccess: true,
  accessTaken: false,
  ...over,
});
const department = (over: Partial<DepartmentView>): DepartmentView => ({
  id: uid(10),
  name: "",
  purpose: null,
  builtInKey: null,
  isOn: true,
  workGoesTo: null,
  members: [],
  earlier: [],
  jobs: [],
  firstEmptyDay: null,
  access: null,
  accessWaits: false,
  ...over,
});

const PAYSLIPS = uid(50);
const FEES = uid(51);
const KAPOOR = place({ id: uid(101), staffId: uid(201), name: "Neha Kapoor", head: { from: "2026-04-01", to: null }, isHead: true, jobs: [{ id: PAYSLIPS, name: "Payslips" }] });
const RAO = place({ id: uid(102), staffId: uid(202), name: "Tarun Rao", from: "2026-12-01" });
const MEERA = place({ id: uid(103), staffId: uid(203), name: "Meera Desk" });
const OFFICE = department({ id: uid(11), name: "Office", builtInKey: "office", access: "pupils.admit", purpose: "Admissions, certificates and families' questions", members: [MEERA] });
const FINANCE = department({
  id: uid(12),
  name: "Finance",
  builtInKey: "finance",
  purpose: "Fees, salaries and payslips",
  access: "pay.manage",
  members: [KAPOOR, RAO],
  jobs: [
    { id: PAYSLIPS, name: "Payslips", rahat: true, holders: ["Neha Kapoor"] },
    { id: FEES, name: "Fee receipts", rahat: false, holders: [] },
  ],
});
const MEDICAL = department({ id: uid(13), name: "Medical", builtInKey: "medical", isOn: false, access: "health.manage", firstEmptyDay: TODAY });
const LIBRARY = department({ id: uid(14), name: "Library", isOn: false, workGoesTo: { id: FINANCE.id, name: "Finance", office: false } });

const PAGE: DepartmentsPage = {
  departments: [OFFICE, FINANCE, MEDICAL, LIBRARY],
  staff: [
    { id: KAPOOR.staffId, name: "Neha Kapoor", role: "accounts", signsIn: true, takenAway: [], operations: [{ departmentId: uid(12), name: "Finance", key: "finance", from: "2026-04-01", to: null }] },
    { id: RAO.staffId, name: "Tarun Rao", role: "accounts", signsIn: true, takenAway: [], operations: [{ departmentId: uid(12), name: "Finance", key: "finance", from: "2026-12-01", to: null }] },
    { id: MEERA.staffId, name: "Meera Desk", role: "office", signsIn: true, takenAway: [], operations: [{ departmentId: uid(11), name: "Office", key: "office", from: "2026-04-01", to: null }] },
    { id: uid(204), name: "Asha Verma", role: "office", signsIn: true, takenAway: ["pay.manage"], operations: [] },
    { id: uid(205), name: "Ram Driver", role: "support", signsIn: false, takenAway: [], operations: [] },
    { id: uid(206), name: "Sunita Teacher", role: "teacher", signsIn: true, takenAway: [], operations: [] },
    { id: uid(207), name: "Anita Admin", role: "admin", signsIn: true, takenAway: [], operations: [] },
  ],
  subjects: [{ subjectId: uid(60), subject: "Science", members: ["Sunita Teacher"], heads: ["Priya Iyer"] }],
};

function reads(page: DepartmentsPage = PAGE, route: { name: string } | null = { name: "Finance" }) {
  return { page: vi.fn(async () => page), salaryRoute: vi.fn(async () => route) } satisfies DepartmentReads;
}
const tool = (name: string, admin = true, r: DepartmentReads = reads()): AnyRahatTool => setupDepartmentTools(ctx(admin), r).find((t) => t.name === name)!;
const ask = <T extends Record<string, unknown>>(base: T) => (over: Partial<T>) => ({ ...base, ...over });
const dept = ask({ do: "add", department: null as string | null, name: null as string | null, purpose: null as string | null, workGoesTo: null as string | null });
const member = ask({ do: "add", department: "Finance" as string | null, person: null as string | null, on: null as string | null });
const job = ask({ do: "give", department: "Finance" as string | null, job: null as string | null, name: null as string | null, person: null as string | null });

describe("which department the words name", () => {
  it("finds one by its name, without 'the' or 'department', by Rahat's name when the school renamed it, or by words of its name", () => {
    expect(departmentNamed(PAGE.departments, "the Finance department")).toBe(FINANCE);
    expect(departmentNamed(PAGE.departments, "medical")).toBe(MEDICAL);
    const accounts = { ...FINANCE, name: "Accounts office" };
    expect(departmentNamed([OFFICE, accounts], "Finance")).toBe(accounts);
    expect(departmentNamed([OFFICE, accounts], "accounts")).toBe(accounts);
    expect(departmentNamed(PAGE.departments, "Transport")).toEqual([]);
  });
});

describe("school_departments", () => {
  it("tells any member of staff who is in each department today, who holds its jobs and where their salary question goes", async () => {
    const done = await tool("school_departments", false).run({ department: null, person: null }, undefined);
    const out = done.output as { departments: Record<string, unknown>[]; salaryQuestions: string; subjectDepartments: string[] };
    const finance = out.departments.find((d) => d.name === "Finance")!;
    // Tarun Rao joins later, which only the admin reads.
    expect(finance).toMatchObject({ on: true, head: "Neha Kapoor", people: ["Neha Kapoor (head; Payslips)"] });
    expect(finance.namedJobs).toEqual(["Payslips: Neha Kapoor (Rahat's own: work reaches its holder first)", "Fee receipts: nobody holds it"]);
    expect(finance).not.toHaveProperty("switchOn");
    expect(out.departments.find((d) => d.name === "Library")).toMatchObject({ on: false, workGoesTo: "Finance" });
    expect(out.departments.find((d) => d.name === "Medical")).toMatchObject({
      on: false,
      workGoesTo: "the Office",
      beingInItLets: "see and record every child's health information, once it is switched on, except for anyone the admin unticks it for; only the admin sees whose, so do not say whether a particular person in it has it",
    });
    expect(out.salaryQuestions).toContain("goes to Finance");
    expect(out.subjectDepartments).toEqual(["Science: head Priya Iyer"]);
    expect(done.line).toBe("2 of 4 departments on");
  });

  it("also tells the admin each place's days, who joins later, and what switching one on needs", async () => {
    const out = (await tool("school_departments").run({ department: "the finance department", person: null }, undefined)).output as { department: { people: string[] }; salaryQuestions: string };
    expect(out.department.people).toEqual(["Neha Kapoor (head; Payslips; since 1 Apr 2026)", "Tarun Rao (joins it 1 Dec 2026)"]);
    expect(out.salaryQuestions).toContain("Payslips");
    const all = (await tool("school_departments").run({ department: null, person: null }, undefined)).output as { departments: Record<string, unknown>[] };
    expect(all.departments.find((d) => d.name === "Medical")?.switchOn).toContain("nobody who can sign in is in it from");
    expect(all.departments.find((d) => d.name === "Finance")?.beingInItLets).toBe("see and record every employee's salary, except for anyone the admin unticks it for (shown on their place)");
  });

  it("says where a salary question goes while nobody else in Finance looks after salaries, and leaves the line out when that read fails", async () => {
    const one = (await tool("school_departments", false, reads(PAGE, null)).run({ department: null, person: null }, undefined)).output as { salaryQuestions: string };
    expect(one.salaryQuestions).toMatch(/^While nobody in Finance besides this person can see payslips, .* goes to one person who looks after salaries/);
    const off = { ...PAGE, departments: [OFFICE, { ...FINANCE, isOn: false }, MEDICAL, LIBRARY] };
    expect(((await tool("school_departments", false, reads(off, null)).run({ department: null, person: null }, undefined)).output as { salaryQuestions: string }).salaryQuestions).toMatch(/^While Finance is switched off, /);
    const failing = { page: vi.fn(async () => PAGE), salaryRoute: vi.fn(async () => Promise.reject(new Error("read failed"))) };
    expect((await tool("school_departments", false, failing).run({ department: null, person: null }, undefined)).output).not.toHaveProperty("salaryQuestions");
  });

  it("reads one person's departments, a subject department, and says which departments there are when a name fits none", async () => {
    const kapoor = (await tool("school_departments", false).run({ department: null, person: "Kapoor" }, undefined)).output;
    expect(kapoor).toEqual({
      person: "Neha Kapoor",
      workDepartments: ["Finance: head; Payslips"],
      beingInItLets: ["Finance: see and record every employee's salary, except for anyone the admin unticks it for; only the admin sees whose, so do not say whether a particular person in it has it"],
    });
    const science = (await tool("school_departments", false).run({ department: "Science department", person: null }, undefined)).output;
    expect(science).toMatchObject({ subjectDepartment: "Science", heads: ["Priya Iyer"], teachingIt: ["Sunita Teacher"] });
    const none = (await tool("school_departments", false).run({ department: "Transport", person: null }, undefined)).output;
    expect(none).toMatchObject({ notFound: 'No department called "Transport".', departments: ["Office", "Finance", "Medical", "Library"] });
    const exams = { ...PAGE, departments: [OFFICE, department({ id: uid(15), name: "Exam cell" }), department({ id: uid(16), name: "Exam office" })] };
    expect((await tool("school_departments", false, reads(exams)).run({ department: "Exam", person: null }, undefined)).output).toEqual({ several: 'More than one department fits "Exam": ask which.', departments: ["Exam cell", "Exam office"] });
  });
});

describe("change_department", () => {
  it("is the admin's only, as School set-up is", async () => {
    const done = await tool("change_department", false).run(dept({ name: "Library" }), undefined);
    expect(done.card).toBeUndefined();
    expect(done.line).toBe("Not this person's work");
  });

  it("adds one of the school's own as a card that cannot be undone, and refuses a name it has", async () => {
    const done = await tool("change_department").run(dept({ name: "Hostel", purpose: "Boarders and wardens" }), undefined);
    expect(done.card).toEqual({ tool: "add_department", title: "Add Hostel to the school's departments", proposal: { schoolId: uid(1), name: "Hostel", purpose: "Boarders and wardens" }, cannotUndo: true });
    expect(done.output).toEqual({ waiting: CARD_WAITING, card: "Add Hostel to the school's departments" });
    expect((await tool("change_department").run(dept({ name: "library" }), undefined)).output).toEqual({ notProposed: "The school already has Library, switched off: switch it on instead." });
  });

  it("renames one with Undo, keeping what it had for the card to check", async () => {
    const done = await tool("change_department").run(dept({ do: "rename", department: "Finance", name: "Accounts" }), undefined);
    expect(done.card).toMatchObject({ tool: "edit_department", title: "Rename Finance to Accounts", cannotUndo: false, proposal: { departmentId: FINANCE.id, name: "Accounts", purpose: FINANCE.purpose, rahat: true, before: { name: "Finance", purpose: FINANCE.purpose } } });
    expect((await tool("change_department").run(dept({ do: "rename", department: "Library", name: "Finance" }), undefined)).card).toBeUndefined();
  });

  it("switches one on only once someone who can sign in is in it for every day ahead", async () => {
    const medical = await tool("change_department").run(dept({ do: "switch_on", department: "Medical" }), undefined);
    expect(medical.card).toBeUndefined();
    expect((medical.output as { notProposed: string }).notProposed).toContain("Nobody is in Medical yet.");
    const ready = { ...PAGE, departments: [OFFICE, FINANCE, { ...MEDICAL, firstEmptyDay: null, members: [place({ name: "Dr Bose" })] }, LIBRARY] };
    const done = await tool("change_department", true, reads(ready)).run(dept({ do: "switch_on", department: "Medical" }), undefined);
    expect(done.card).toMatchObject({ tool: "switch_department_on", cannotUndo: true, proposal: { departmentId: MEDICAL.id, name: "Medical", office: false, access: "health.manage", finance: false } });
  });

  it("switches one off into a switched-on department it names, never the Office, and never one whose own work comes to it", async () => {
    const asks = await tool("change_department").run(dept({ do: "switch_off", department: "Finance" }), undefined);
    expect(asks.output).toMatchObject({ switchedOn: ["Office"] });
    expect(await tool("change_department").run(dept({ do: "switch_off", department: "Finance", workGoesTo: "the office" }), undefined)).toMatchObject({ output: { notProposed: expect.stringContaining("work") } });
    const free = { ...PAGE, departments: [OFFICE, FINANCE, MEDICAL] };
    const done = await tool("change_department", true, reads(free)).run(dept({ do: "switch_off", department: "Finance", workGoesTo: "the office" }), undefined);
    expect(done.card).toMatchObject({ tool: "switch_department_off", title: "Switch Finance off", cannotUndo: true, proposal: { departmentId: FINANCE.id, wasOn: true, toId: OFFICE.id, to: "the Office", access: "pay.manage" } });
    const office = await tool("change_department").run(dept({ do: "switch_off", department: "Office", workGoesTo: "Finance" }), undefined);
    expect(office.output).toEqual({ notProposed: "The Office is always on." });
    // An off department: where its work goes.
    const library = await tool("change_department").run(dept({ do: "switch_off", department: "Library", workGoesTo: "Office" }), undefined);
    expect(library.card).toMatchObject({ title: "Send Library's work to the Office", proposal: { wasOn: false, toId: OFFICE.id } });
    // Medical names no department, so its work goes to the Office already.
    expect((await tool("change_department").run(dept({ do: "switch_off", department: "Medical", workGoesTo: "Office" }), undefined)).output).toEqual({ notProposed: "The work of Medical goes to the Office already." });
  });
});

describe("change_department_member", () => {
  it("puts a member of staff in a department, with Undo only from today on", async () => {
    const done = await tool("change_department_member").run(member({ person: "Asha" }), undefined);
    expect(done.card).toMatchObject({
      tool: "add_department_member",
      title: "Put Asha Verma in Finance",
      cannotUndo: false,
      proposal: { departmentId: FINANCE.id, staffId: uid(204), person: "Asha Verma", from: TODAY, today: TODAY, undo: true, access: "pay.manage", accessTaken: true, signsIn: true, isOn: true, office: false },
    });
    const earlier = await tool("change_department_member").run(member({ person: "Asha", on: "2026-11-01" }), undefined);
    expect(earlier.card).toMatchObject({ cannotUndo: true, proposal: { undo: false } });
    expect((await tool("change_department_member").run(member({ person: "Kapoor" }), undefined)).output).toEqual({ notProposed: "Neha Kapoor is in Finance already." });
  });

  it("puts Asha Verma (a clerk) in the Office with a card that says she admits children there, and tells everyone the Office's work is everyone's in it", async () => {
    const done = await tool("change_department_member").run(member({ department: "Office", person: "Asha" }), undefined);
    expect(done.card).toMatchObject({ tool: "add_department_member", proposal: { departmentId: OFFICE.id, office: true, access: "pupils.admit", accessTaken: false } });
    for (const admin of [true, false]) {
      const read = await tool("school_departments", admin).run({ department: "Office", person: null }, undefined);
      expect(JSON.stringify(read.output)).toContain("everyone in it, whatever their Staff page took away; to stop someone, end their place in it");
      expect(JSON.stringify(read.output)).not.toContain("untick");
    }
  });

  // Harsh, 26 December 2026: a person is in only one of the Office, Finance, HR and IT, and a teacher in none of them.
  it("proposes no place in Finance or the Office for a teacher, nor in Finance for the admin or a clerk of the Office, and any other department for a teacher", async () => {
    const add = async (department: string, person: string, on: string | null = null) => tool("change_department_member").run(member({ department, person, on }), undefined);
    const teacher = { notProposed: "A teacher can't be in the Office, Finance, HR or IT. They can be in any other department." };
    for (const department of ["Finance", "Office"]) {
      const done = await add(department, "Sunita");
      expect(done.card, department).toBeUndefined();
      expect(done.output, department).toEqual(teacher);
    }
    expect((await add("Library", "Sunita")).card).toMatchObject({ title: "Put Sunita Teacher in Library" });
    expect((await add("Finance", "Anita")).output).toEqual({ notProposed: "The admin can't be in Finance, HR or IT. They can be in the Office and in any other department." });
    expect((await add("Office", "Anita")).card).toMatchObject({ title: "Put Anita Admin in Office" });
    expect((await add("Finance", "Meera")).output).toEqual({
      notProposed: "Meera Desk is in the Office, and a person is in only one of the Office, Finance, HR and IT at a time. End that place first, then put them in this one from the day after.",
    });
    expect((await add("Medical", "Meera")).card).toMatchObject({ title: "Put Meera Desk in Medical" });
    // Tarun Rao joins Finance on 1 December, so he is not put in the Office before it either.
    expect((await add("Office", "Rao")).output).toMatchObject({ notProposed: expect.stringMatching(/^Tarun Rao is to be in Finance from 1 December 2026, and .* Remove that place first\.$/) });
  });

  it("asks about the day it is given: Meera Desk, whose last day in the Office is 30 November, joins Finance from 1 December and not before", async () => {
    const until = { ...PAGE, staff: PAGE.staff.map((s) => (s.id === MEERA.staffId ? { ...s, operations: [{ ...s.operations[0]!, to: "2026-11-30" }] } : s)) };
    const add = (on: string | null) => tool("change_department_member", true, reads(until)).run(member({ department: "Finance", person: "Meera", on }), undefined);
    expect((await add("2026-12-01")).card).toMatchObject({ title: "Put Meera Desk in Finance", proposal: { from: "2026-12-01" } });
    for (const on of [null, "2026-11-30"]) {
      const done = await add(on);
      expect(done.card, String(on)).toBeUndefined();
      expect(done.output, String(on)).toEqual({
        notProposed: "Meera Desk has a place in the Office up to 30 November 2026, and a person is in only one of the Office, Finance, HR and IT at a time. Put them in this one from the day after.",
      });
    }
  });

  it("tells Rahat how to stop someone in the Office as the refusals do: end their place, and only what they were given by name besides", () => {
    const { description } = tool("change_department_member");
    expect(description).toContain(`to stop someone end their place in it. If you also gave them "admit children" as an ability of their own, end that on their Staff page too.`);
    expect(description).not.toContain("where their kind of account");
  });

  it("says on the card that a clerk stops admitting children when their place in the Office ends, and not that the admin does", async () => {
    const office = (members: typeof OFFICE.members) => reads({ ...PAGE, departments: [{ ...OFFICE, members }, FINANCE, MEDICAL, LIBRARY] });
    const second = place({ id: uid(104), staffId: uid(207), name: "Anita Admin" });
    const end = async (person: string) => (await tool("change_department_member", true, office([MEERA, second])).run(member({ do: "end", department: "Office", person, on: "2026-12-05" }), undefined)).card;
    expect(await end("Meera")).toMatchObject({ proposal: { person: "Meera Desk", office: true } });
    expect(await end("Anita")).toMatchObject({ proposal: { person: "Anita Admin", office: false } });
    // Nor of a place in any other department.
    const finance = await tool("change_department_member").run(member({ do: "end", person: "Kapoor", on: "2026-12-05" }), undefined);
    expect(finance.card).toMatchObject({ proposal: { person: "Neha Kapoor", office: false } });
  });

  it("refuses to end or remove the place that keeps a switched-on department staffed, as the database would", async () => {
    // Only Neha Kapoor is in Finance until Tarun Rao joins on 1 December.
    const gap = await tool("change_department_member").run(member({ do: "end", person: "Kapoor", on: "2026-11-25" }), undefined);
    expect(gap.card).toBeUndefined();
    expect((gap.output as { notProposed: string }).notProposed).toContain("Finance would have nobody in it who can sign in from");
    const covered = await tool("change_department_member").run(member({ do: "end", person: "Kapoor", on: "2026-12-05" }), undefined);
    expect(covered.card).toMatchObject({ tool: "end_department_member", cannotUndo: true, proposal: { memberId: KAPOOR.id, on: "2026-12-05", from: "2026-04-01", until: null, headship: { from: "2026-04-01", to: null }, jobs: ["Payslips"] } });
    expect((await tool("change_department_member").run(member({ do: "remove", person: "Kapoor" }), undefined)).output).toEqual({
      notProposed: "Their place began before today, so it stays on record: end it instead.",
    });
    const rao = await tool("change_department_member").run(member({ do: "remove", person: "Rao" }), undefined);
    expect(rao.card).toMatchObject({ tool: "remove_department_member", proposal: { memberId: RAO.id, from: "2026-12-01", to: null, head: false, jobs: [] } });
  });

  it("names one head at a time, and ends a headship that began before today on yesterday", async () => {
    const second = await tool("change_department_member").run(member({ do: "make_head", person: "Rao" }), undefined);
    expect((second.output as { notProposed: string }).notProposed).toContain("Neha Kapoor is head of Finance.");
    const ends = await tool("change_department_member").run(member({ do: "end_head", person: "Kapoor" }), undefined);
    expect(ends.card).toMatchObject({ tool: "set_department_head", title: "Neha Kapoor is no longer head of Finance", proposal: { make: false, from: null, endsOn: "2026-11-21" } });
    const office = await tool("change_department_member").run(member({ do: "make_head", department: "Office", person: "Meera" }), undefined);
    expect(office.card).toMatchObject({ proposal: { make: true, from: TODAY, endsOn: null } });
  });

  it("unticks and ticks what a place in Finance lets a person see, with Undo, saying when the Staff page still wins", async () => {
    const untick = await tool("change_department_member").run(member({ do: "untick_access", person: "Kapoor" }), undefined);
    expect(untick.card).toMatchObject({ tool: "set_department_access", title: "Neha Kapoor no longer sees salaries through Finance", cannotUndo: false, proposal: { code: "pay.manage", carries: false } });
    const taken = { ...PAGE, departments: [OFFICE, { ...FINANCE, members: [{ ...KAPOOR, carriesAccess: false, accessTaken: true }, RAO] }, MEDICAL, LIBRARY] };
    const tick = await tool("change_department_member", true, reads(taken)).run(member({ do: "tick_access", person: "Kapoor" }), undefined);
    expect(tick.card).toMatchObject({ proposal: { carries: true } });
    expect(tick.output).toMatchObject({ waiting: CARD_WAITING, note: expect.stringContaining("still wins") });
    // The Office has no tick: everyone in it admits children (Harsh, 26 December 2026).
    const office = await tool("change_department_member").run(member({ do: "untick_access", department: "Office", person: "Meera" }), undefined);
    expect(office.card).toBeUndefined();
    expect(office.output).toEqual({ notProposed: "Everyone in the Office does its work, so there is nothing to untick. To stop someone, end their place in it. If you also gave them \"admit children\" as an ability of their own, end that on their Staff page too." });
  });

  it("unticks what a place in Transport lets a person see, also before the school uses Rahat's transport", async () => {
    const transport = department({ id: uid(15), name: "Transport", builtInKey: "transport", access: "transport.manage", members: [KAPOOR] });
    const asked = member({ do: "untick_access", department: "Transport", person: "Kapoor" });
    const untick = await tool("change_department_member", true, reads({ ...PAGE, departments: [OFFICE, transport] })).run(asked, undefined);
    expect(untick.card).toMatchObject({ title: "Neha Kapoor no longer sees bus lists through Transport", proposal: { code: "transport.manage", carries: false } });
    const before = await tool("change_department_member", true, reads({ ...PAGE, departments: [OFFICE, { ...transport, accessWaits: true }] })).run(asked, undefined);
    expect(before.card).toMatchObject({ title: "Neha Kapoor won't see bus lists through Transport once the school uses Rahat's transport", proposal: { accessWaits: true, carries: false } });
  });

  it("ticks bus lists again for Neha Kapoor before the school uses Rahat's transport as something she will see, and says so when it is ticked already", async () => {
    const transport = (carriesAccess: boolean) =>
      department({ id: uid(15), name: "Transport", builtInKey: "transport", access: "transport.manage", accessWaits: true, members: [{ ...KAPOOR, carriesAccess }] });
    const asked = member({ do: "tick_access", department: "Transport", person: "Kapoor" });
    const tick = (ticked: boolean) => tool("change_department_member", true, reads({ ...PAGE, departments: [OFFICE, transport(ticked)] })).run(asked, undefined);
    expect((await tick(false)).card).toMatchObject({ title: "Neha Kapoor will see bus lists through Transport once the school uses Rahat's transport", proposal: { accessWaits: true, carries: true } });
    expect((await tick(true)).output).toEqual({ notProposed: "Neha Kapoor's place in Transport is ticked already: they will see bus lists once the school uses Rahat's transport." });
  });
});

describe("change_department_job", () => {
  it("gives a named job with Undo, and never stops Rahat's own", async () => {
    const give = await tool("change_department_job").run(job({ job: "fee receipts", person: "Rao" }), undefined);
    expect(give.card).toMatchObject({ tool: "give_department_job", title: "Give Fee receipts to Tarun Rao", cannotUndo: false, proposal: { memberId: RAO.id, jobId: FEES, from: "2026-12-01", today: TODAY, payslips: false } });
    expect((await tool("change_department_job").run(job({ do: "stop", job: "Payslips" }), undefined)).output).toEqual({ notProposed: "Rahat's own jobs stay in use: Rahat sends their work to whoever holds them." });
    expect((await tool("change_department_job").run(job({ do: "take_back", job: "Payslips", person: "Rao" }), undefined)).output).toEqual({ notProposed: "Tarun Rao doesn't hold Payslips." });
    const back = await tool("change_department_job").run(job({ do: "take_back", job: "Payslips", person: "Kapoor" }), undefined);
    expect(back.card).toMatchObject({ tool: "take_back_department_job", cannotUndo: true });
  });

  it("adds, renames and stops the school's own jobs, and names the jobs there are when one fits none", async () => {
    expect((await tool("change_department_job").run(job({ do: "add", name: "Scholarships" }), undefined)).card).toMatchObject({ tool: "add_department_job", proposal: { departmentId: FINANCE.id, name: "Scholarships" }, cannotUndo: true });
    expect((await tool("change_department_job").run(job({ do: "rename", job: "Payslips", name: "Salary slips" }), undefined)).card).toMatchObject({ tool: "rename_department_job", cannotUndo: false, proposal: { before: "Payslips", name: "Salary slips", rahat: true } });
    expect((await tool("change_department_job").run(job({ do: "stop", job: "Fee receipts" }), undefined)).card).toMatchObject({ tool: "retire_department_job", proposal: { jobId: FEES, holders: [] } });
    expect((await tool("change_department_job").run(job({ job: "Transport passes", person: "Rao" }), undefined)).output).toEqual({
      notFound: 'Finance has no named job called "Transport passes".',
      namedJobs: ["Payslips", "Fee receipts"],
    });
  });
});
