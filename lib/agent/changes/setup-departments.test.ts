import { describe, expect, it, vi } from "vitest";
import { changeRuntime } from "./carry-out";
import { changeSpec, editedVersion, fieldsOf } from "./index";
import { SETUP_WORDS } from "./setup-run";
import {
  addDepartmentChange,
  addDepartmentMemberChange,
  departmentAccessChange,
  departmentHeadChange,
  endDepartmentMemberChange,
  giveDepartmentJobChange,
  removeDepartmentMemberChange,
  SETUP_DEPARTMENT_CHANGES,
  switchDepartmentOffChange,
  switchDepartmentOnChange,
  type AccessSet,
  type DepartmentEdit,
  type DepartmentSwitchOff,
  type HeadSet,
  type JobGive,
  type MemberAdd,
  type MemberEnd,
} from "./setup-departments";
import { setupDepartmentRuntimes, type PlaceNow, type SetupDepartmentActions, type SetupDepartmentNow } from "./setup-departments-run";

/** The admin's cards for departments (docs/departments.md, "Departments in the Rahat bar"): what each reads, carrying out only what the card showed, and Undo only while nothing changed since. */

const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const CTX = { slug: "dev-school", db: {} as never, cardId: uid(900) };
const TODAY = "2026-11-22";

const FINANCE = uid(12);
const OFFICE = uid(11);
const PLACE = uid(101);
const JOB = uid(50);

const EDIT: DepartmentEdit = { departmentId: FINANCE, name: "Accounts", purpose: "Fees and salaries", rahat: true, before: { name: "Finance", purpose: "Fees, salaries and payslips" } };
const OFF: DepartmentSwitchOff = { departmentId: FINANCE, name: "Finance", wasOn: true, toId: OFFICE, to: "the Office", access: "pay.manage" };
const ADD: MemberAdd = { departmentId: FINANCE, department: "Finance", office: false, isOn: true, access: "pay.manage", staffId: uid(204), person: "Sunita Teacher", signsIn: true, accessTaken: false, from: TODAY, today: TODAY, undo: true };
const END: MemberEnd = { memberId: PLACE, department: "Finance", person: "Neha Kapoor", from: "2026-04-01", on: "2026-12-05", until: null, headship: { from: "2026-04-01", to: null }, jobs: ["Payslips"] };
const HEAD: HeadSet = { memberId: PLACE, department: "Finance", person: "Neha Kapoor", make: true, from: TODAY, endsOn: null };
const ACCESS: AccessSet = { memberId: PLACE, department: "Finance", person: "Neha Kapoor", code: "pay.manage", carries: false };
const GIVE: JobGive = { memberId: PLACE, jobId: JOB, department: "Finance", job: "Payslips", person: "Tarun Rao", from: "2026-12-01", today: TODAY, payslips: true };

const placeNow = (over: Partial<PlaceNow> = {}): PlaceNow => ({ from: TODAY, to: null, isHead: false, headFrom: null, headTo: null, carriesAccess: true, jobs: 0, ...over });

function actions(over: Partial<SetupDepartmentActions> = {}): SetupDepartmentActions {
  const ok = vi.fn(async () => ({ ok: true as const }));
  return {
    addDepartment: vi.fn(async () => ({ ok: true as const, id: uid(70) })),
    changeDepartment: ok,
    switchDepartmentOn: ok,
    switchDepartmentOff: ok,
    addDepartmentMember: vi.fn(async () => ({ ok: true as const, id: uid(71) })),
    endDepartmentMember: ok,
    removeDepartmentMember: vi.fn(async () => ({ ok: true as const })),
    setDepartmentHead: ok,
    setDepartmentAccess: vi.fn(async () => ({ ok: true as const })),
    addDepartmentJob: vi.fn(async () => ({ ok: true as const, id: uid(72) })),
    renameDepartmentJob: ok,
    retireDepartmentJob: ok,
    giveDepartmentJob: ok,
    takeBackDepartmentJob: vi.fn(async () => ({ ok: true as const })),
    ...over,
  } as unknown as SetupDepartmentActions;
}
function now(over: Partial<SetupDepartmentNow> = {}): SetupDepartmentNow {
  return {
    department: vi.fn(async () => ({ name: "Finance", purpose: "Fees, salaries and payslips", isOn: true })),
    place: vi.fn(async () => placeNow()),
    job: vi.fn(async () => ({ name: "Payslips", retired: false })),
    holds: vi.fn(async () => true),
    today: () => TODAY,
    ...over,
  };
}
const undoOf = (done: unknown) => ({ undoWith: (done as { undoWith: unknown }).undoWith }) as never;

describe("School set-up's cards for departments", () => {
  it("are the changes Rahat knows, each with its own server half", () => {
    for (const spec of SETUP_DEPARTMENT_CHANGES) {
      expect(changeSpec(spec.tool), spec.tool).toBe(spec);
      expect(changeRuntime(spec.tool), spec.tool).not.toBeNull();
    }
    expect(SETUP_DEPARTMENT_CHANGES).toHaveLength(14);
  });

  it("say before the tap what each change does and how to put right what can't be undone", () => {
    expect(addDepartmentChange.lines({ schoolId: uid(1), name: "Hostel", purpose: null })).toEqual([
      "Hostel joins the school's departments",
      "It starts switched off. Put someone in it, then switch it on.",
      "A department is never deleted, so this can't be undone from here: rename it or leave it off.",
    ]);
    expect(switchDepartmentOnChange.lines({ departmentId: FINANCE, name: "Finance", office: false, access: "pay.manage", finance: true })).toEqual([
      "Switch Finance on",
      "Everyone in Finance reads the messages sent to Finance. The admin reads them too.",
      "Being in Finance also lets a person see and record every employee's salary, unless you untick it for them.",
      'A salary question ("Not received" on a payslip) goes to Finance while someone in it looks after salaries.',
      "To switch Finance off again, ask Rahat or use the Departments page.",
    ]);
    expect(switchDepartmentOffChange.lines(OFF)[1]).toBe("Its work goes to the Office while it is off, and the messages still open with it move there.");
    expect(switchDepartmentOffChange.lines({ ...OFF, wasOn: false })).toEqual(["Finance's work goes to the Office", "Finance stays off. To change it again, ask Rahat or use the Departments page."]);
    expect(addDepartmentMemberChange.lines(ADD)).toEqual([
      "Sunita Teacher joins Finance from 22 Nov 2026",
      "In Finance, they read the messages sent to Finance.",
      "Joining Finance lets Sunita Teacher see and record every employee's salary.",
    ]);
    // Everyone in the Office admits children, whatever the Staff page took away (Harsh, 26 December 2026).
    expect(addDepartmentMemberChange.lines({ ...ADD, departmentId: OFFICE, department: "Office", office: true, access: "pupils.admit", accessTaken: true })).toEqual([
      "Sunita Teacher joins Office from 22 Nov 2026",
      "In Office, they read the messages sent to the office, families' messages included.",
      "Joining the Office lets Sunita Teacher admit children, record a child leaving and do the rest of the office's work for every child.",
    ]);
    expect(addDepartmentMemberChange.lines({ ...ADD, signsIn: false })).toEqual([
      "Sunita Teacher joins Finance from 22 Nov 2026",
      "Sunita Teacher can't sign in to Rahat, so they won't see Finance's work, and Finance needs someone in it who can sign in as well.",
    ]);
    // A driver does sign in, to their own bus (Harsh, 22 December 2026).
    expect(addDepartmentMemberChange.lines({ ...ADD, person: "Ramesh Test", signsIn: false, ownBus: true })[1]).toBe(
      "Ramesh Test signs in to their own bus only, so they won't see Finance's work, and Finance needs someone in it who can sign in as well.",
    );
    expect(fieldsOf(addDepartmentMemberChange, ADD)).toEqual([{ key: "from", label: "From", kind: "date", hint: "Today or a later day, so Undo can take it back." }]);
    // A card with Undo keeps its place from today on, since the page removes only such a place.
    expect(editedVersion(addDepartmentMemberChange, ADD, { from: "2026-11-01" })).toBeNull();
    expect(editedVersion(addDepartmentMemberChange, { ...ADD, from: "2026-11-01", undo: false }, { from: "2026-10-01" })).toMatchObject({ from: "2026-10-01" });
    expect(fieldsOf(addDepartmentMemberChange, { ...ADD, from: "2026-11-01", undo: false })[0]).not.toHaveProperty("hint");
    expect(endDepartmentMemberChange.lines(END)).toEqual([
      "Neha Kapoor leaves Finance after 5 Dec 2026",
      "They have been in it since 1 Apr 2026.",
      "Their time as its head ends with it.",
      "They stop holding Payslips then.",
      "If it was a mistake, put them in it again from the next day.",
    ]);
    expect(endDepartmentMemberChange.lines({ ...END, headship: { from: "2027-01-01", to: null }, jobs: [] })).toEqual([
      "Neha Kapoor leaves Finance after 5 Dec 2026",
      "They have been in it since 1 Apr 2026.",
      "Their time as its head, due from 1 Jan 2027, never begins.",
      "If it was a mistake, put them in it again from the next day.",
    ]);
    // The Office's work ends with the place, unless it was given by name (Harsh, 26 December 2026: it comes with being in the Office).
    expect(endDepartmentMemberChange.lines({ ...END, department: "Office", headship: null, jobs: [], office: true })).toEqual([
      "Neha Kapoor leaves Office after 5 Dec 2026",
      "They have been in it since 1 Apr 2026.",
      'They stop admitting children then. If you also gave them "admit children" as an ability of their own, end that on their Staff page too.',
      "If it was a mistake, put them in it again from the next day.",
    ]);
    // Read against the last day as Edit leaves it: a headship that ends first is not mentioned, and one an earlier day now comes before never begins.
    expect(endDepartmentMemberChange.lines({ ...END, headship: { from: "2026-04-01", to: "2026-11-30" } })).not.toContain("Their time as its head ends with it.");
    const edited = editedVersion(endDepartmentMemberChange, { ...END, headship: { from: "2026-12-01", to: null } }, { on: "2026-11-25" });
    expect(endDepartmentMemberChange.lines(edited as MemberEnd)).toContain("Their time as its head, due from 1 Dec 2026, never begins.");
    expect(endDepartmentMemberChange.schema.safeParse({ ...END, on: "2026-03-31" }).success).toBe(false);
    expect(removeDepartmentMemberChange.lines({ memberId: PLACE, department: "Finance", person: "Tarun Rao", from: "2026-12-01", to: null, head: true, jobs: ["Payslips"] })).toEqual([
      "Remove Tarun Rao from Finance",
      "Their place, from 1 Dec 2026, is taken off as if it was never there.",
      "Their time as its head goes with it.",
      "They no longer hold Payslips.",
      "If it was a mistake, put them in it again.",
    ]);
    expect(departmentHeadChange.lines({ ...HEAD, make: false, from: null, endsOn: "2026-11-21" })[1]).toBe("Their last day as head is 21 Nov 2026, so someone else can be head from today.");
    expect(departmentHeadChange.lines({ ...HEAD, make: false, from: null, endsOn: null })[1]).toBe("Their headship begins today or later, so it is taken off as if it was never there.");
    expect(departmentHeadChange.schema.safeParse({ ...HEAD, from: null }).success).toBe(false);
    expect(giveDepartmentJobChange.lines(GIVE)).toEqual([
      "Tarun Rao will hold Payslips in Finance from 1 Dec 2026",
      "A salary question reaches whoever holds Payslips first, when they are the only holder at work that day and can see payslips; otherwise it waits for everyone in Finance.",
    ]);
    expect(switchDepartmentOffChange.schema.safeParse({ ...OFF, toId: FINANCE }).success).toBe(false);
  });
});

describe("Approve on a department card", () => {
  it("renames through the page's own action, and Undo names it back only while it is as Rahat left it", async () => {
    const a = actions();
    const n = now();
    const rt = setupDepartmentRuntimes(a, n).edit_department!;
    const done = await rt.carryOut(EDIT, CTX);
    expect(done).toMatchObject({ ok: true, summary: "Renamed Finance to Accounts" });
    expect(a.changeDepartment).toHaveBeenCalledWith("dev-school", FINANCE, { name: "Accounts", purpose: "Fees and salaries" });
    // Renamed since: Undo leaves it.
    expect(await rt.undo(undoOf(done), CTX)).toEqual({ ok: true, outcome: "changed_since" });
    const still = setupDepartmentRuntimes(a, now({ department: vi.fn(async () => ({ name: "Accounts", purpose: "Fees and salaries", isOn: true })) })).edit_department!;
    expect(await still.undo(undoOf(done), CTX)).toEqual({ ok: true, outcome: "undone" });
    expect(a.changeDepartment).toHaveBeenLastCalledWith("dev-school", FINANCE, { name: "Finance", purpose: "Fees, salaries and payslips" });
    // Named otherwise since the card was made: Approve changes nothing.
    const moved = setupDepartmentRuntimes(actions(), now({ department: vi.fn(async () => ({ name: "Money", purpose: null, isOn: true })) })).edit_department!;
    expect(await moved.carryOut(EDIT, CTX)).toEqual({ ok: false, reason: "changed_since", words: SETUP_WORDS.changedSince });
  });

  it("switches off into the department the card named, only while it is still on, and has no Undo", async () => {
    const a = actions();
    const rt = setupDepartmentRuntimes(a, now()).switch_department_off!;
    expect(await rt.carryOut(OFF, CTX)).toMatchObject({ ok: true, summary: "Switched Finance off; its work goes to the Office" });
    expect(a.switchDepartmentOff).toHaveBeenCalledWith("dev-school", FINANCE, OFFICE);
    const offAlready = setupDepartmentRuntimes(actions(), now({ department: vi.fn(async () => ({ name: "Finance", purpose: null, isOn: false })) })).switch_department_off!;
    expect((await offAlready.carryOut(OFF, CTX)).ok).toBe(false);
    expect((await rt.undo({ undoWith: null } as never, CTX)).ok).toBe(false);
  });

  it("puts a person in, and Undo removes their place only while it stands as the card made it", async () => {
    const a = actions();
    const rt = setupDepartmentRuntimes(a, now()).add_department_member!;
    const done = await rt.carryOut(ADD, CTX);
    expect(done).toMatchObject({ ok: true, summary: "Put Sunita Teacher in Finance from 22 Nov 2026" });
    expect(a.addDepartmentMember).toHaveBeenCalledWith("dev-school", FINANCE, { staffId: uid(204), from: TODAY });
    expect(await rt.undo(undoOf(done), CTX)).toEqual({ ok: true, outcome: "undone" });
    expect(a.removeDepartmentMember).toHaveBeenCalledWith("dev-school", uid(71));
    for (const since of [placeNow({ jobs: 1 }), placeNow({ isHead: true, headFrom: TODAY }), placeNow({ carriesAccess: false }), placeNow({ to: "2026-12-31" })]) {
      const changed = setupDepartmentRuntimes(a, now({ place: vi.fn(async () => since) })).add_department_member!;
      expect(await changed.undo(undoOf(done), CTX)).toEqual({ ok: true, outcome: "changed_since" });
    }
  });

  it("removes a place only while it stands as the card showed it, never taking a head or a job it didn't name", async () => {
    const REMOVE = { memberId: PLACE, department: "Finance", person: "Tarun Rao", from: "2026-12-01", to: null, head: false, jobs: [] };
    const a = actions();
    const asShown = setupDepartmentRuntimes(a, now({ place: vi.fn(async () => placeNow({ from: "2026-12-01" })) })).remove_department_member!;
    expect(await asShown.carryOut(REMOVE, CTX)).toMatchObject({ ok: true, summary: "Removed Tarun Rao from Finance" });
    expect(a.removeDepartmentMember).toHaveBeenCalledWith("dev-school", PLACE);
    for (const since of [placeNow({ from: "2026-12-01", jobs: 1 }), placeNow({ from: "2026-12-01", isHead: true, headFrom: "2026-12-01" }), placeNow({ from: "2026-12-02" })]) {
      const b = actions();
      const changed = setupDepartmentRuntimes(b, now({ place: vi.fn(async () => since) })).remove_department_member!;
      expect(await changed.carryOut(REMOVE, CTX)).toEqual({ ok: false, reason: "changed_since", words: SETUP_WORDS.changedSince });
      expect(b.removeDepartmentMember).not.toHaveBeenCalled();
    }
  });

  it("ends a place only on the days the card showed, and names a head only while nobody is head", async () => {
    const a = actions();
    const ends = setupDepartmentRuntimes(a, now({ place: vi.fn(async () => placeNow({ from: "2026-04-01" })) })).end_department_member!;
    expect(await ends.carryOut(END, CTX)).toMatchObject({ ok: true });
    expect(a.endDepartmentMember).toHaveBeenCalledWith("dev-school", PLACE, "2026-12-05");
    const moved = setupDepartmentRuntimes(actions(), now({ place: vi.fn(async () => placeNow({ from: "2026-04-01", to: "2026-11-30" })) })).end_department_member!;
    expect((await moved.carryOut(END, CTX)).ok).toBe(false);
    const head = setupDepartmentRuntimes(a, now()).set_department_head!;
    expect(await head.carryOut(HEAD, CTX)).toMatchObject({ ok: true, summary: "Made Neha Kapoor head of Finance from 22 Nov 2026" });
    const already = setupDepartmentRuntimes(actions(), now({ place: vi.fn(async () => placeNow({ isHead: true, headFrom: "2026-04-01" })) })).set_department_head!;
    expect((await already.carryOut(HEAD, CTX)).ok).toBe(false);
  });

  it("says on the card what being in Transport lets a person do, before the admin puts Sunita Teacher in it", () => {
    const lines = addDepartmentMemberChange.lines({ ...ADD, department: "Transport", access: "transport.manage" });
    expect(lines).toContain("Joining Transport lets Sunita Teacher look after the school's buses and see every child's stop.");
  });

  it("says it before the school uses Rahat's transport too, when putting Sunita Teacher in Transport and when switching Transport on", () => {
    const waits = { access: "transport.manage", accessWaits: true } as const;
    const will = "being in Transport lets";
    expect(addDepartmentMemberChange.lines({ ...ADD, department: "Transport", ...waits })).toContain(
      `Once the school uses Rahat's transport, ${will} Sunita Teacher look after the school's buses and see every child's stop.`,
    );
    expect(addDepartmentMemberChange.lines({ ...ADD, department: "Transport", isOn: false, ...waits })).toContain(
      "Once Transport is switched on and the school uses Rahat's transport, being in it lets Sunita Teacher look after the school's buses and see every child's stop.",
    );
    expect(switchDepartmentOnChange.lines({ departmentId: FINANCE, name: "Transport", office: false, finance: false, ...waits })).toContain(
      `Once the school uses Rahat's transport, ${will} a person look after the school's buses and see every child's stop, unless you untick it for them.`,
    );
  });

  it("says, when Neha Kapoor's box for bus lists is ticked or unticked before the school uses Rahat's transport, what she will see from then, never that she sees it now", async () => {
    const TICK: AccessSet = { ...ACCESS, department: "Transport", code: "transport.manage", carries: true };
    const LETS = "look after the school's buses and see every child's stop.";
    expect(departmentAccessChange.lines(TICK)).toEqual(["Neha Kapoor sees bus lists through Transport again", `Being in Transport lets them ${LETS}`]);
    const waiting: AccessSet = { ...TICK, accessWaits: true };
    expect(departmentAccessChange.lines(waiting)).toEqual([
      "Neha Kapoor will see bus lists through Transport once the school uses Rahat's transport",
      `From then, being in Transport lets them ${LETS}`,
    ]);
    expect(departmentAccessChange.lines({ ...waiting, carries: false })[0]).toBe("Neha Kapoor won't see bus lists through Transport once the school uses Rahat's transport");
    const rt = setupDepartmentRuntimes(actions(), now({ place: vi.fn(async () => placeNow({ carriesAccess: false })) })).set_department_access!;
    expect(await rt.carryOut(waiting, CTX)).toMatchObject({ ok: true, summary: "Neha Kapoor will see bus lists through Transport once the school uses Rahat's transport" });
  });

  it("unticks access with Undo that ticks it back, unless it was ticked again since", async () => {
    const a = actions();
    const rt = setupDepartmentRuntimes(a, now()).set_department_access!;
    const done = await rt.carryOut(ACCESS, CTX);
    expect(done).toMatchObject({ ok: true, summary: "Neha Kapoor no longer sees salaries through Finance" });
    expect(a.setDepartmentAccess).toHaveBeenCalledWith("dev-school", PLACE, false);
    const asLeft = setupDepartmentRuntimes(a, now({ place: vi.fn(async () => placeNow({ carriesAccess: false })) })).set_department_access!;
    expect(await asLeft.undo(undoOf(done), CTX)).toEqual({ ok: true, outcome: "undone" });
    expect(a.setDepartmentAccess).toHaveBeenLastCalledWith("dev-school", PLACE, true);
    expect(await rt.undo(undoOf(done), CTX)).toEqual({ ok: true, outcome: "changed_since" });
  });

  it("gives a named job, and Undo takes it back while they still hold it", async () => {
    const a = actions();
    const rt = setupDepartmentRuntimes(a, now()).give_department_job!;
    const done = await rt.carryOut(GIVE, CTX);
    expect(done).toMatchObject({ ok: true, summary: "Gave Payslips in Finance to Tarun Rao" });
    expect(await rt.undo(undoOf(done), CTX)).toEqual({ ok: true, outcome: "undone" });
    expect(a.takeBackDepartmentJob).toHaveBeenCalledWith("dev-school", PLACE, JOB);
    const gone = setupDepartmentRuntimes(a, now({ holds: vi.fn(async () => false) })).give_department_job!;
    expect(await gone.undo(undoOf(done), CTX)).toEqual({ ok: true, outcome: "changed_since" });
  });

  it("says the page's refusal in its own words", async () => {
    const refused = setupDepartmentRuntimes(actions({ addDepartment: vi.fn(async () => ({ ok: false as const, error: "That name is taken." })) as never }), now()).add_department!;
    expect(await refused.carryOut({ schoolId: uid(1), name: "Hostel", purpose: null }, CTX)).toMatchObject({ ok: false, reason: "refused" });
  });
});
