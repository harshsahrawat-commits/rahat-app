// Keeps the departments the screens know equal to the ones the database
// seeds into every school.
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { PERMISSION_CODES } from "@/lib/permissions/catalogue";
import {
  countsOn,
  DEPARTMENT_ACCESS,
  accessHasTick,
  departmentAccess,
  firstEmptyDay,
  headDays,
  headshipOn,
  isOperationsDepartment,
  jobHoldersOn,
  keptOutByKind,
  keptOutWords,
  OFFICE_KEY,
  officeEndedOn,
  officeEndedOnStaffPage,
  officeEndedWords,
  officeWorkEnded,
  oneOperationsWords,
  otherOperationsPlace,
  officeInWords,
  officeStartingSentence,
  officeAdmitsWords,
  officeOutweighing,
  officeOutweighsWords,
  placeGives,
  placeGivesOnOrAfter,
  PRESET_DEPARTMENTS,
  PRESET_DEPARTMENT_JOBS,
  staffsOn,
  subjectDepartments,
  type AccessPlace,
  type MembershipDays,
} from "./departments";

const MIGRATION = readFileSync(
  path.join(__dirname, "../../supabase/migrations/20261120220000_departments.sql"),
  "utf8",
);
const SEED = MIGRATION.match(/function public\.seed_default_departments[\s\S]*?\n\$\$;/)?.[0] ?? "";
const ACCESS_MIGRATION = readFileSync(
  path.join(__dirname, "../../supabase/migrations/20261226180000_library_in_the_menu_and_its_department.sql"),
  "utf8",
);
const ACCESS_CODE = ACCESS_MIGRATION.match(/function public\.department_access_code[\s\S]*?\n\$\$;/)?.[0] ?? "";

describe("the preset departments", () => {
  it("match the departments the migration seeds into every school, row for row", () => {
    const rows = [...SEED.matchAll(/\('([a-z_]+)', '((?:[^']|'')+)', '((?:[^']|'')+)', (\d+)\)/g)];
    expect(rows.length).toBe(PRESET_DEPARTMENTS.length);
    rows.forEach(([, key, name, purpose, sortOrder], i) => {
      expect({
        key,
        name: name!.replace(/''/g, "'"),
        purpose: purpose!.replace(/''/g, "'"),
        sortOrder: Number(sortOrder),
      }).toEqual(PRESET_DEPARTMENTS[i]);
    });
  });

  it("have unique keys and names, in the order they are listed, with the Office first", () => {
    expect(new Set(PRESET_DEPARTMENTS.map((d) => d.key)).size).toBe(PRESET_DEPARTMENTS.length);
    expect(new Set(PRESET_DEPARTMENTS.map((d) => d.name.toLowerCase())).size).toBe(PRESET_DEPARTMENTS.length);
    const orders = PRESET_DEPARTMENTS.map((d) => d.sortOrder);
    expect(orders).toEqual([...orders].sort((a, b) => a - b));
    expect(PRESET_DEPARTMENTS[0]!.key).toBe(OFFICE_KEY);
    // The rule that keeps the Office on names it by this key.
    expect(MIGRATION).toContain(`built_in_key = '${OFFICE_KEY}'`);
  });

  it("ship the named jobs the migration seeds, each inside a preset department", () => {
    const jobs = [...SEED.matchAll(/select s, d\.id, '([a-z_]+)', '((?:[^']|'')+)'[\s\S]*?d\.built_in_key = '([a-z_]+)'/g)].map(
      ([, key, name, department]) => ({ department, key, name }),
    );
    expect(jobs).toEqual(PRESET_DEPARTMENT_JOBS);
    for (const job of PRESET_DEPARTMENT_JOBS) {
      expect(PRESET_DEPARTMENTS.map((d) => d.key), job.key).toContain(job.department);
    }
  });
});

describe("who counts in a department on a day, and who keeps it staffed (as department_first_empty_day reads it)", () => {
  const m = (over: Partial<MembershipDays> = {}): MembershipDays => ({ from: "2026-11-01", to: null, joinedOn: null, leftOn: null, signsIn: true, ...over });

  it("counts a member inside their membership, from their joining day, up to their last day", () => {
    expect(countsOn(m(), "2026-11-21")).toBe(true);
    expect(countsOn(m(), "2026-10-31")).toBe(false);
    expect(countsOn(m({ to: "2026-11-30" }), "2026-11-30")).toBe(true);
    expect(countsOn(m({ to: "2026-11-30" }), "2026-12-01")).toBe(false);
    // Added on 20 November to join on 1 December: not there yet.
    expect(countsOn(m({ from: "2026-11-20", joinedOn: "2026-12-01" }), "2026-11-25")).toBe(false);
    expect(countsOn(m({ from: "2026-11-20", joinedOn: "2026-12-01" }), "2026-12-01")).toBe(true);
    expect(countsOn(m({ leftOn: "2026-11-21" }), "2026-11-21")).toBe(true);
    expect(countsOn(m({ leftOn: "2026-11-21" }), "2026-11-22")).toBe(false);
  });

  it("finds no empty day while someone is in it for good", () => {
    expect(firstEmptyDay([m()], "2026-11-21")).toBeNull();
    expect(firstEmptyDay([m({ to: "2026-11-30" }), m({ from: "2026-12-01" })], "2026-11-21")).toBeNull();
  });

  it("finds today when nobody is in it, and the day after the last one leaves", () => {
    expect(firstEmptyDay([], "2026-11-21")).toBe("2026-11-21");
    // The plan's example: Ms Kapoor's last day is 30 November and Mr Arun is removed.
    expect(firstEmptyDay([m({ leftOn: "2026-11-30" })], "2026-11-21")).toBe("2026-12-01");
    // A gap between two memberships.
    expect(firstEmptyDay([m({ to: "2026-11-25" }), m({ from: "2026-11-27" })], "2026-11-21")).toBe("2026-11-26");
    // Someone joining later does not cover today.
    expect(firstEmptyDay([m({ from: "2026-11-20", joinedOn: "2026-12-01" })], "2026-11-21")).toBe("2026-11-21");
  });

  it("walks along whoever stays longest", () => {
    const members = [m({ to: "2026-11-28" }), m({ from: "2026-11-25", to: "2026-12-05" }), m({ from: "2026-12-03", leftOn: "2026-12-10" })];
    expect(firstEmptyDay(members, "2026-11-21")).toBe("2026-12-11");
  });

  it("counts only someone who can sign in towards keeping it staffed (#901)", () => {
    const driver = m({ signsIn: false });
    expect(countsOn(driver, "2026-11-21")).toBe(true);
    expect(staffsOn(driver, "2026-11-21")).toBe(false);
    expect(staffsOn(m(), "2026-11-21")).toBe(true);
    // A driver alone keeps it staffed on no day; beside Ms Kapoor, who leaves on 30 November, Finance is empty from 1 December.
    expect(firstEmptyDay([driver], "2026-11-21")).toBe("2026-11-21");
    expect(firstEmptyDay([driver, m({ leftOn: "2026-11-30" })], "2026-11-21")).toBe("2026-12-01");
  });
});

describe("headDays and headshipOn: a head has days of their own, never beyond their place", () => {
  const head = (headFrom: string | null, headTo: string | null, to: string | null = null) => ({ to, isHead: headFrom !== null, headFrom, headTo });

  it("runs from head_from to the earlier of head_to and the place's last day", () => {
    expect(headDays(head("2026-11-21", null))).toEqual({ from: "2026-11-21", to: null });
    expect(headDays(head("2026-11-21", "2026-12-31", "2026-11-30"))).toEqual({ from: "2026-11-21", to: "2026-11-30" });
    expect(headDays(head("2026-11-21", "2026-11-25", "2026-11-30"))).toEqual({ from: "2026-11-21", to: "2026-11-25" });
  });

  it("holds no day when the place is not head, or ended before the headship was to begin", () => {
    expect(headDays(head(null, null))).toBeNull();
    expect(headDays(head("2026-12-05", null, "2026-11-30"))).toBeNull();
  });

  it("says whether the member is head on a day, will be, or was", () => {
    expect(headshipOn(head("2026-11-01", null), "2026-11-21")).toBe("now");
    expect(headshipOn(head("2026-11-21", null), "2026-11-21")).toBe("now");
    expect(headshipOn(head("2026-11-22", null), "2026-11-21")).toBe("later");
    expect(headshipOn(head("2026-11-01", "2026-11-20"), "2026-11-21")).toBe("ended");
    expect(headshipOn(head("2026-11-01", null, "2026-11-20"), "2026-11-21")).toBe("ended");
    expect(headshipOn(head(null, null), "2026-11-21")).toBeNull();
  });
});

describe("jobHoldersOn: a named job is held only while the place holds", () => {
  const place = (from: string, to: string | null, leftOn: string | null = null): Omit<MembershipDays, "signsIn"> => ({ from, to, joinedOn: null, leftOn });

  it("leaves out a holder whose place ended, so the job reads nobody holds it (#920 review)", () => {
    // Ms Kapoor held Payslips; her place ended on 20 November.
    const held = [{ jobId: "payslips", name: "Ms Kapoor", place: place("2026-11-01", "2026-11-20") }];
    expect(jobHoldersOn(held, "2026-11-20").get("payslips")).toEqual(["Ms Kapoor"]);
    expect(jobHoldersOn(held, "2026-11-21").get("payslips")).toBeUndefined();
  });

  it("leaves out a place still to begin and one whose holder has left the school, and names the rest in order", () => {
    const held = [
      { jobId: "payslips", name: "Mr Verma", place: place("2026-11-01", null) },
      { jobId: "payslips", name: "Ms Arun", place: place("2026-11-01", null) },
      { jobId: "payslips", name: "Mr Das", place: place("2026-12-01", null) },
      { jobId: "payslips", name: "Ms Iyer", place: place("2026-11-01", null, "2026-11-15") },
    ];
    expect(jobHoldersOn(held, "2026-11-21").get("payslips")).toEqual(["Mr Verma", "Ms Arun"]);
  });
});

describe("subjectDepartments: every head of a subject is shown", () => {
  it("keeps both heads when a subject has two (#920 review), and names a head who also teaches once", () => {
    const rows = [
      { subjectId: "maths", name: "Ms Rao", isHead: true },
      { subjectId: "maths", name: "Mr Mehta", isHead: true },
      { subjectId: "maths", name: "Ms Sen", isHead: false },
      { subjectId: "english", name: "Mr Das", isHead: false },
    ];
    const bySubject = subjectDepartments(rows);
    expect(bySubject.get("maths")).toEqual({ heads: ["Mr Mehta", "Ms Rao"], members: ["Ms Sen"] });
    expect(bySubject.get("english")).toEqual({ heads: [], members: ["Mr Das"] });
  });
});

describe("the Office in words", () => {
  it("is the Office while it keeps Rahat's name, and the name the school gave it otherwise", () => {
    expect(officeInWords("Office")).toBe("the Office");
    expect(officeInWords(null)).toBe("the Office");
    expect(officeInWords(" ")).toBe("the Office");
    expect(officeInWords("Front desk")).toBe("Front desk");
    expect(officeStartingSentence("Office")).toBe("The Office");
    expect(officeStartingSentence("front desk")).toBe("Front desk");
  });
});

describe("the access a department carries (D5)", () => {
  it("matches department_access_code() in the migration, key for key", () => {
    const rows = [...ACCESS_CODE.matchAll(/when '([a-z_]+)' then '([a-z_.]+)'/g)].map(([, key, code]) => [key, code]);
    expect(rows.length).toBeGreaterThan(0);
    expect(Object.fromEntries(rows)).toEqual(DEPARTMENT_ACCESS);
  });

  it("is carried only by Rahat's own departments, and each code is one the catalogue knows", () => {
    for (const [key, code] of Object.entries(DEPARTMENT_ACCESS)) {
      expect(PRESET_DEPARTMENTS.map((d) => d.key), key).toContain(key);
      expect(PERMISSION_CODES, code).toContain(code);
    }
  });

  // Harsh, 26 December 2026: "let everyone in the office department handle admissions as well as when a child is leaving"
  // (migration 20261226120000). Until then the Office carried nothing.
  it("is admitting children for everyone in the Office, with no tick to take it from one person, as Finance's, Medical's, Transport's and Library's have", () => {
    expect(departmentAccess(OFFICE_KEY)).toBe("pupils.admit");
    expect(accessHasTick("pupils.admit")).toBe(false);
    expect(accessHasTick("pay.manage")).toBe(true);
    expect(accessHasTick("health.manage")).toBe(true);
    expect(accessHasTick("transport.manage")).toBe(true);
    expect(accessHasTick("library.manage")).toBe(true);
  });

  it("says why admitting children is not taken from someone in the Office, by the school's own name for it", () => {
    expect(officeAdmitsWords("Mrs Gupta", "Office")).toBe(
      "Mrs Gupta is in the Office, and everyone in the Office admits children and records a child leaving. To stop them, end their place in the Office on the Departments page. If you also gave them \"admit children\" as an ability of their own, end that on their Staff page too.",
    );
    expect(officeAdmitsWords("Mrs Gupta", "Front desk")).toContain("everyone in Front desk admits children");
  });

  it("outweighs a take-away of admitting children on Mrs Gupta's Staff page, not what was given to her or a take-away of other work, and only on days her place in the Office counts", () => {
    const taken = { code: "pupils.admit", given: false };
    const place = { valid_from: "2026-06-01", valid_to: "2026-12-26", carries_access: false, departments: { name: "Office", built_in_key: "office", is_on: true } };
    const gupta = { joined_on: "2026-06-01", left_on: null };
    expect(officeOutweighing(taken, [place], gupta, "2026-12-26")).toBe("Office");
    expect(officeOutweighing(taken, [place], gupta, "2026-12-27")).toBeNull();
    expect(officeOutweighing(taken, [place], { ...gupta, left_on: "2026-12-20" }, "2026-12-26")).toBeNull();
    expect(officeOutweighing(taken, [{ ...place, departments: { ...place.departments, built_in_key: "finance" } }], gupta, "2026-12-26")).toBeNull();
    expect(officeOutweighing({ ...taken, given: true }, [place], gupta, "2026-12-26")).toBeNull();
    expect(officeOutweighing({ ...taken, code: "notices.send" }, [place], gupta, "2026-12-26")).toBeNull();
    expect(officeOutweighsWords("Office")).toBe("no effect while they are in the Office");
  });

  it("is Finance's salaries, Medical's health information, Transport's buses and Library's books, and nothing for a department of the school's own", () => {
    expect(departmentAccess("finance")).toBe("pay.manage");
    expect(departmentAccess("medical")).toBe("health.manage");
    expect(departmentAccess("transport")).toBe("transport.manage");
    expect(departmentAccess("library")).toBe("library.manage");
    expect(departmentAccess("sports")).toBeNull();
    expect(departmentAccess(null)).toBeNull();
    // A key is matched as it is, not through the object's own properties.
    expect(departmentAccess("toString")).toBeNull();
  });
});

// Harsh, 26 December 2026: a person is in only one of the operations departments, a teacher in none of them, and the
// admin in the Office alone (migration 20261226140000).
describe("one operations department for each person", () => {
  it("keeps a teacher out of the Office, Finance, HR and IT and the admin out of all but the Office, and nobody out of any other department", () => {
    for (const key of ["office", "finance", "hr", "it"]) expect(keptOutByKind("teacher", key), key).toBe("teacher");
    for (const key of ["finance", "hr", "it"]) expect(keptOutByKind("admin", key), key).toBe("admin");
    expect(keptOutByKind("admin", "office")).toBeNull();
    for (const role of ["office", "accounts", "support", "principal"]) expect(keptOutByKind(role, "finance"), role).toBeNull();
    for (const key of ["transport", "library", "sports", "exam_cell", "medical", null]) {
      expect(isOperationsDepartment(key), String(key)).toBe(false);
      expect(keptOutByKind("teacher", key), String(key)).toBeNull();
      expect(keptOutByKind("admin", key), String(key)).toBeNull();
    }
  });

  it("finds Mrs Gupta's place in the Office until its last day, 31 December, when she is to join Finance, and not from the day after", () => {
    const office = { departmentId: "d-office", name: "Office", key: "office", from: "2026-06-01", to: "2026-12-31" };
    const finance = { id: "d-finance", key: "finance" };
    expect(otherOperationsPlace([office], finance, "2026-12-31")).toBe(office);
    expect(otherOperationsPlace([office], finance, "2027-01-01")).toBeNull();
    expect(otherOperationsPlace([{ ...office, to: null }], finance, "2027-01-01")).toMatchObject({ key: "office" });
    // One that begins later counts as well, since a new place has no last day.
    expect(otherOperationsPlace([{ ...office, from: "2027-04-01", to: null }], finance, "2026-12-26")).toMatchObject({ from: "2027-04-01" });
    expect(otherOperationsPlace([office], { id: "d-office", key: "office" }, "2026-12-26")).toBeNull();
    expect(otherOperationsPlace([office], { id: "d-medical", key: "medical" }, "2026-12-26")).toBeNull();
  });

  it("blames no place while the date is cleared on the Departments page, not even one that ended years ago", () => {
    const office = { departmentId: "d-office", name: "Office", key: "office", from: "2020-04-01", to: "2021-03-31" };
    expect(otherOperationsPlace([office], { id: "d-finance", key: "finance" }, "")).toBeNull();
    expect(otherOperationsPlace([{ ...office, to: null }], { id: "d-finance", key: "finance" }, "")).toBeNull();
  });

  it("says why in the school's own name for the department", () => {
    expect(oneOperationsWords("Mrs Gupta", { name: "Front desk", key: "office" })).toBe(
      "Mrs Gupta is in Front desk, and a person is in only one of the Office, Finance, HR and IT at a time. End that place first, then put them in this one from the day after.",
    );
    // Tarun Rao joins the Office on 1 December: a place that has not begun can't be ended, only removed.
    expect(oneOperationsWords("Tarun Rao", { name: "Office", key: "office" }, "2026-12-01")).toBe(
      "Tarun Rao is to be in the Office from 1 December 2026, and a person is in only one of the Office, Finance, HR and IT at a time. Remove that place first.",
    );
    expect(oneOperationsWords("They", { name: "Finance", key: "finance" }, "2026-12-01")).toMatch(/^They are to be in Finance from 1 December 2026, and/);
    // Mrs Gupta's last day in the Office is set, or has passed: nothing to end.
    expect(oneOperationsWords("Mrs Gupta", { name: "Office", key: "office" }, null, "2026-12-18")).toBe(
      "Mrs Gupta has a place in the Office up to 18 December 2026, and a person is in only one of the Office, Finance, HR and IT at a time. Put them in this one from the day after.",
    );
    // One that has not begun is removed, whatever last day it has.
    expect(oneOperationsWords("Tarun Rao", { name: "Office", key: "office" }, "2027-01-01", "2027-03-31")).toMatch(/Remove that place first\.$/);
    expect(oneOperationsWords("They", { name: null, key: null })).toMatch(/^They are in another of the school's operations departments, and/);
    expect(keptOutWords("teacher")).toBe("A teacher can't be in the Office, Finance, HR or IT. They can be in any other department.");
    expect(keptOutWords("admin")).toBe("The admin can't be in Finance, HR or IT. They can be in the Office and in any other department.");
  });
});

// The Office's work comes with being in the Office (Harsh, 26 December 2026), so it ends with the place.
describe("when someone's work for the Office ended", () => {
  const office = (from: string, to: string | null) => ({ key: "office", from, to });
  it("is the last day of Mrs Gupta's latest place there, from the day after it, and nothing while she is in the Office or if she never was", () => {
    expect(officeEndedOn([office("2026-06-01", "2026-12-25")], "2026-12-25")).toBeNull();
    expect(officeEndedOn([office("2026-06-01", "2026-12-25")], "2026-12-26")).toBe("2026-12-25");
    expect(officeEndedOn([office("2026-06-01", "2026-08-31"), office("2026-10-01", "2026-11-30")], "2026-12-26")).toBe("2026-11-30");
    expect(officeEndedOn([office("2026-06-01", "2026-08-31"), office("2026-10-01", null)], "2026-12-26")).toBeNull();
    // Back from 1 January: until then her latest place is the one that ended.
    expect(officeEndedOn([office("2026-06-01", "2026-12-25"), office("2027-01-01", null)], "2026-12-26")).toBe("2026-12-25");
    expect(officeEndedOn([], "2026-12-26")).toBeNull();
    expect(officeEndedOn([office("2027-01-01", null)], "2026-12-26")).toBeNull();
    expect(officeEndedOn([{ key: "finance", from: "2026-06-01", to: "2026-12-25" }], "2026-12-26")).toBeNull();
  });

  it("is said of Mrs Gupta after her place ended, not once she has left, nor once she was given it by name for the whole school that day, and still when only for one Class, from later, until earlier, or taken away", () => {
    const kind = { builtInKey: "office", codes: ["pupils.admit"] };
    const ended = [office("2026-06-01", "2026-12-25")];
    const by = (over: object = {}) => [{ code: "pupils.admit", given: true, scope: "school", from: "2026-12-26", to: null, ...over }];
    const said = (abilities: ReturnType<typeof by> = [], person: object = {}, day = "2026-12-26") => officeWorkEnded({ kind, left: false, ...person }, abilities, ended, day);
    expect(said()).toBe("2026-12-25");
    expect(said([], {}, "2026-12-25")).toBeNull();
    expect(said([], { left: true })).toBeNull();
    expect(said(by())).toBeNull();
    expect(said(by({ to: "2026-12-26" }))).toBeNull();
    for (const over of [{ scope: "classes" }, { scope: "section" }, { from: "2026-12-27" }, { from: "2026-12-01", to: "2026-12-25" }, { given: false }, { code: "notices.send" }]) {
      expect(said(by(over)), JSON.stringify(over)).toBe("2026-12-25");
    }
    // Taken away for the whole school that day too, what was given by name does nothing, as in the database (holds_ability()).
    const taken = (over: object = {}) => by({ given: false, from: "2026-08-01", ...over })[0]!;
    expect(said([...by(), taken()])).toBe("2026-12-25");
    expect(said([...by(), taken({ to: "2026-12-26" })])).toBe("2026-12-25");
    for (const over of [{ to: "2026-12-25" }, { from: "2026-12-27" }, { scope: "classes" }, { code: "notices.send" }]) {
      expect(said([...by(), taken(over)]), JSON.stringify(over)).toBeNull();
    }
    // The admin may always, and a kind that never gave it stopped nothing.
    expect(said([], { kind: { builtInKey: "admin", codes: ["pupils.admit"] } })).toBeNull();
    expect(said([], { kind: { builtInKey: "teacher", codes: [] } })).toBeNull();
    expect(said([], { kind: null })).toBeNull();
  });

  it("is worked out on her Staff page from the rows that page reads: until the end of her own last day, and still when she was given it for one Class alone", () => {
    const kind = { built_in_key: "office", codes: ["pupils.admit"] };
    const place = { valid_from: "2026-06-01", valid_to: "2026-12-25", departments: { name: "Front desk", built_in_key: "office" } };
    const row = (over: object = {}) => ({ code: "pupils.admit", given: true, scope: "school", valid_from: "2026-12-26", valid_to: null, ...over });
    const on = (abilities: ReturnType<typeof row>[] = [], left_on: string | null = null) => officeEndedOnStaffPage({ left_on }, kind, abilities, [place], "2026-12-26");
    const ended = { office: "Front desk", on: "2026-12-25", byName: { given: false, taken: false } };
    expect(on()).toEqual(ended);
    expect(on([], "2026-12-26")).toEqual(ended);
    expect(on([], "2026-12-27")).toEqual(ended);
    expect(on([], "2026-12-25")).toBeNull();
    expect(on([row()])).toBeNull();
    expect(on([row({ scope: "classes" })])).toEqual(ended);
    expect(on([row({ scope: "section" })])).toEqual(ended);
    expect(on([row({ valid_from: "2026-12-27" })])).toEqual(ended);
    expect(on([row({ valid_from: "2026-12-01", valid_to: "2026-12-25" })])).toEqual(ended);
    expect(on([row(), row({ given: false, valid_from: "2026-08-01" })])).toEqual({ ...ended, byName: { given: true, taken: true } });
    expect(officeEndedOnStaffPage({ left_on: null }, kind, [], [{ ...place, valid_to: null }], "2026-12-26")).toBeNull();
    expect(officeEndedOnStaffPage({ left_on: null }, null, [], [place], "2026-12-26")).toBeNull();
    expect(officeEndedOnStaffPage({ left_on: null }, kind, [], [], "2026-12-26")).toBeNull();
  });

  it("says to end a take-away of it first, since nothing given by name works beside one, and only that when it was given already", () => {
    const start = "Mrs Gupta's place in the Office ended on 25 Dec 2026, so their kind of account no longer lets them admit children or record a child leaving. \"Admit children\" is also taken away from them for the whole school. If they still should,";
    expect(officeEndedWords("Mrs Gupta", "Office", "25 Dec 2026", { given: false, taken: true })).toBe(
      `${start} end that on their Staff page first and give them "admit children" for the whole school as an ability of their own, or put them back in the Office.`,
    );
    expect(officeEndedWords("Mrs Gupta", "Office", "25 Dec 2026", { given: true, taken: true })).toBe(
      `${start} end that on their Staff page, and what they were given by name lets them again, or put them back in the Office.`,
    );
  });

  it("says what that stopped and how to give it back", () => {
    expect(officeEndedWords("Mrs Gupta", "Office", "25 Dec 2026", { given: false, taken: false })).toBe(
      "Mrs Gupta's place in the Office ended on 25 Dec 2026, so their kind of account no longer lets them admit children or record a child leaving. If they still should, give them \"admit children\" for the whole school as an ability of their own, or put them back in the Office.",
    );
  });
});

describe("placeGives: whether a place in Finance or Medical gives its access on a day (as department_gives() reads it, #967)", () => {
  const FINANCE: AccessPlace = { key: "finance", isOn: true, carriesAccess: true, from: "2026-06-01", to: null, joinedOn: null, leftOn: null };

  it("gives Finance's salaries on any day its place covers, and not Medical's health information", () => {
    expect(placeGives(FINANCE, "pay.manage", "2026-11-05")).toBe(true);
    expect(placeGives(FINANCE, "pay.manage", "2026-06-01")).toBe(true);
    expect(placeGives(FINANCE, "health.manage", "2026-11-05")).toBe(false);
    expect(placeGives({ ...FINANCE, key: "medical" }, "health.manage", "2026-11-05")).toBe(true);
  });

  it("gives nothing once the admin unticks it, while the department is off, or from the Office or a department of the school's own", () => {
    expect(placeGives({ ...FINANCE, carriesAccess: false }, "pay.manage", "2026-11-05")).toBe(false);
    expect(placeGives({ ...FINANCE, isOn: false }, "pay.manage", "2026-11-05")).toBe(false);
    expect(placeGives({ ...FINANCE, key: OFFICE_KEY }, "pay.manage", "2026-11-05")).toBe(false);
    expect(placeGives({ ...FINANCE, key: null }, "pay.manage", "2026-11-05")).toBe(false);
  });

  it("gives nothing before the place starts or after its last day, before the person joins the school or after they leave", () => {
    expect(placeGives(FINANCE, "pay.manage", "2026-05-31")).toBe(false);
    expect(placeGives({ ...FINANCE, to: "2026-11-04" }, "pay.manage", "2026-11-05")).toBe(false);
    expect(placeGives({ ...FINANCE, to: "2026-11-05" }, "pay.manage", "2026-11-05")).toBe(true);
    expect(placeGives({ ...FINANCE, joinedOn: "2026-11-06" }, "pay.manage", "2026-11-05")).toBe(false);
    expect(placeGives({ ...FINANCE, joinedOn: "2026-11-05" }, "pay.manage", "2026-11-05")).toBe(true);
    expect(placeGives({ ...FINANCE, leftOn: "2026-11-04" }, "pay.manage", "2026-11-05")).toBe(false);
    expect(placeGives({ ...FINANCE, leftOn: "2026-11-05" }, "pay.manage", "2026-11-05")).toBe(true);
  });
});

describe("placeGives: a place in the Office admits children (Harsh, 26 December 2026)", () => {
  const PLACE: AccessPlace = { key: OFFICE_KEY, isOn: true, carriesAccess: true, from: "2026-06-01", to: null, joinedOn: null, leftOn: null };

  it("gives admitting children on the days the place covers, and nothing of Finance's or Medical's", () => {
    expect(placeGives(PLACE, "pupils.admit", "2026-12-26")).toBe(true);
    expect(placeGives(PLACE, "pupils.admit", "2026-05-31")).toBe(false);
    expect(placeGives({ ...PLACE, to: "2026-12-25" }, "pupils.admit", "2026-12-26")).toBe(false);
    expect(placeGives({ ...PLACE, leftOn: "2026-12-25" }, "pupils.admit", "2026-12-26")).toBe(false);
    expect(placeGives(PLACE, "health.manage", "2026-12-26")).toBe(false);
    expect(placeGives({ ...PLACE, key: "finance" }, "pupils.admit", "2026-12-26")).toBe(false);
  });

  it("gives it even where the place's own tick is off, which Finance's and Medical's heed", () => {
    expect(placeGives({ ...PLACE, carriesAccess: false }, "pupils.admit", "2026-12-26")).toBe(true);
    expect(placeGives({ ...PLACE, key: "medical", carriesAccess: false }, "health.manage", "2026-12-26")).toBe(false);
  });
});

describe("placeGivesOnOrAfter: whether a place gives its access on a day or any day after it (#967)", () => {
  const FINANCE: AccessPlace = { key: "finance", isOn: true, carriesAccess: true, from: "2026-12-01", to: null, joinedOn: null, leftOn: null };

  it("counts a place that begins later, or a person who joins later, from the day asked", () => {
    expect(placeGivesOnOrAfter(FINANCE, "pay.manage", "2026-11-05")).toBe(true);
    expect(placeGivesOnOrAfter({ ...FINANCE, from: "2026-06-01", joinedOn: "2026-11-20" }, "pay.manage", "2026-11-05")).toBe(true);
    expect(placeGivesOnOrAfter(FINANCE, "health.manage", "2026-11-05")).toBe(false);
  });

  it("gives nothing once the place's last day or the person's last day at school is before the day asked, nor when it never covers a day", () => {
    expect(placeGivesOnOrAfter({ ...FINANCE, from: "2026-06-01", to: "2026-11-30" }, "pay.manage", "2026-12-01")).toBe(false);
    expect(placeGivesOnOrAfter({ ...FINANCE, from: "2026-06-01", leftOn: "2026-11-30" }, "pay.manage", "2026-12-01")).toBe(false);
    expect(placeGivesOnOrAfter({ ...FINANCE, to: "2026-12-31", joinedOn: "2027-01-05" }, "pay.manage", "2026-11-05")).toBe(false);
    expect(placeGivesOnOrAfter({ ...FINANCE, carriesAccess: false }, "pay.manage", "2026-11-05")).toBe(false);
    expect(placeGivesOnOrAfter({ ...FINANCE, isOn: false }, "pay.manage", "2026-11-05")).toBe(false);
  });
});
