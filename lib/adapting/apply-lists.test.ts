import { describe, expect, it } from "vitest";
import {
  LIST_WORDS,
  addedLine,
  classesHeld,
  orderWithAdded,
  sessionHeld,
  staffToLoad,
  studentsToLoad,
  type ChildHeld,
  type ClassHeld,
  type SchoolHeld,
  type StaffMember,
  type StudentRecords,
} from "./apply-lists";
import type { StaffRecord } from "./staff-list";

/**
 * Who on a school's staff list and student list goes into Rahat when its plan
 * is applied: nobody twice, whoever is already there left as they are and
 * the difference told, and a name Rahat cannot place stopping the whole plan.
 */

const TODAY = "2026-11-28";
const none = new Map<string, string>();

describe("the staff list against the staff Rahat has", () => {
  const listed = (id: string, full_name: string, over: Partial<StaffRecord> = {}): StaffRecord => ({ id, full_name, kind: "teacher", ...over }) as StaffRecord;
  const held = (id: string, name: string, over: Partial<StaffMember> = {}): StaffMember => ({ id, name, email: null, phone: null, kind: "teacher", leftOn: null, admin: false, ...over });
  const kindName = (key: string) => ({ teacher: "Teacher", accounts: "Accounts", principal: "Principal" })[key] ?? key;
  const load = (list: StaffRecord[], school: StaffMember[], loaded = none) => staffToLoad(list, school, loaded, TODAY, kindName);
  const went = (out: ReturnType<typeof load>) => {
    if (!out.ok) throw new Error(out.why);
    return { added: out.records.map((r) => r.id), there: Object.fromEntries(out.there), notes: out.notes };
  };

  it("loads everyone into a school with no staff yet", () => {
    expect(went(load([listed("s1", "Anita Sharma"), listed("s2", "Kiran Das")], []))).toEqual({ added: ["s1", "s2"], there: {}, notes: [] });
  });

  it("knows Mrs Sharma by her email, whatever its capitals, and says so when Rahat writes her name another way", () => {
    const out = went(load([listed("s1", "Anita Sharma", { email: "anita@sunrise.test" }), listed("s2", "Kiran Das")], [held("r1", "Anita R Sharma", { email: "Anita@Sunrise.test" })]));
    expect(out).toEqual({ added: ["s2"], there: { s1: "r1" }, notes: [LIST_WORDS.already("staff list", 1, "staff"), LIST_WORDS.otherName("Anita Sharma", "Anita R Sharma", "email")] });
  });

  it("tells two people who share the office's email apart by their names", () => {
    const office = { email: "office@sunrise.test" };
    const out = went(load([listed("s1", "Ravi Kumar", office), listed("s2", "Kiran Das", office)], [held("r1", "Kiran Das", office), held("r2", "Ravi Kumar", office)]));
    expect(out).toEqual({ added: [], there: { s1: "r2", s2: "r1" }, notes: [LIST_WORDS.already("staff list", 2, "staff")] });
  });

  it("knows someone by name where only one of the two has an email or a phone, or their phones agree", () => {
    expect(went(load([listed("s1", "anita  sharma", { email: "anita@sunrise.test" })], [held("r1", "Anita Sharma")])).there).toEqual({ s1: "r1" });
    expect(
      went(load([listed("s1", "Anita Sharma", { email: "new@sunrise.test", phone: "+91 98100 00001" })], [held("r1", "Anita Sharma", { email: "old@sunrise.test", phone: "9810000001" })])).there,
    ).toEqual({ s1: "r1" });
  });

  it("adds a second Anita Sharma whose email and phone are both another's", () => {
    const out = went(load([listed("s1", "Anita Sharma", { email: "b@sunrise.test", phone: "9810000002" })], [held("r1", "Anita Sharma", { email: "a@sunrise.test", phone: "9810000001" })]));
    expect(out).toEqual({ added: ["s1"], there: {}, notes: [] });
  });

  it("applies nothing, naming her, when it cannot tell whether she is the Anita Sharma already there", () => {
    // Another email and no phone to settle it; another phone and no email to settle it; two of the name in Rahat; two of the name on the list.
    const unsure = { ok: false, why: LIST_WORDS.unsureStaff(["Anita Sharma"]) };
    expect(load([listed("s1", "Anita Sharma", { email: "b@sunrise.test" })], [held("r1", "Anita Sharma", { email: "a@sunrise.test" })])).toEqual(unsure);
    expect(load([listed("s1", "Anita Sharma", { phone: "9810000002" })], [held("r1", "Anita Sharma", { phone: "9810000001" })])).toEqual(unsure);
    expect(load([listed("s1", "Anita Sharma")], [held("r1", "Anita Sharma"), held("r2", "Anita Sharma")])).toEqual(unsure);
    expect(load([listed("s1", "Anita Sharma"), listed("s2", "Anita Sharma")], [held("r1", "Anita Sharma")])).toEqual({ ok: false, why: LIST_WORDS.unsureStaff(["Anita Sharma", "Anita Sharma"]) });
  });

  it("does not take a new clerk for the colleague who had the office's email before him", () => {
    // Mrs Das has an address of her own now, and the office's went to Ravi: he is new. Whether she is the Kiran Das there is asked, never guessed.
    const office = { email: "office@sunrise.test" };
    const list = [listed("s1", "Kiran Das", { email: "kiran@sunrise.test", phone: "9810000003" }), listed("s2", "Ravi Kumar", office)];
    expect(went(load(list, [held("r1", "Kiran Das", { ...office, phone: "9810000003" })]))).toMatchObject({ added: ["s2"], there: { s1: "r1" } });
    expect(load(list, [held("r1", "Kiran Das", office)])).toEqual({ ok: false, why: LIST_WORDS.unsureStaff(["Kiran Das"]) });
    // Nobody else of either name, and only the email the same: it may be her new surname, or someone new at her old address.
    expect(load([listed("s1", "Anita Verma", office)], [held("r1", "Anita Sharma", office)])).toEqual({ ok: false, why: LIST_WORDS.unsureStaff(["Anita Verma"]) });
    // Another phone as well: someone new.
    expect(went(load([listed("s1", "Ravi Kumar", { ...office, phone: "9810000002" })], [held("r1", "Kiran Das", { ...office, phone: "9810000003" })]))).toMatchObject({ added: ["s1"], there: {} });
  });

  it("knows a name written with a full stop or a hyphen", () => {
    expect(went(load([listed("s1", "S. Kumar-Rao")], [held("r1", "S Kumar Rao")]))).toMatchObject({ added: [], there: { s1: "r1" } });
  });

  it("does not put the school's admin on the staff a second time, whatever post the list gives them", () => {
    const out = load([listed("s1", "Harish Menon", { kind: "principal", email: "admin@sunrise.test" })], [held("r1", "Harish Menon", { email: "admin@sunrise.test", kind: "admin", admin: true })]);
    expect(went(out)).toMatchObject({ added: [], there: { s1: "r1" } });
    expect(went(out).notes).toContain(LIST_WORDS.otherKind("Harish Menon", "admin", "Principal"));
  });

  it("tells the team of a last day the list gives and Rahat does not have", () => {
    const ravi = (left_on: string) => listed("s1", "Ravi Kumar", { left_on });
    const said = LIST_WORDS.lastDay("Ravi Kumar", "31 December 2026");
    // Still to come when he is added; passed since, on a plan applied again; and passed for someone the school already had.
    expect(went(load([ravi("2026-12-31")], [])).notes).toEqual([said]);
    expect(went(load([ravi("2026-12-31")], [held("r1", "Ravi Kumar")], new Map([["s1", "r1"]]))).notes).toContain(said);
    expect(went(load([ravi("2026-06-30")], [held("r1", "Ravi Kumar")])).notes).toContain(LIST_WORDS.lastDay("Ravi Kumar", "30 June 2026"));
    // Added with the day he left, there is nothing to tell.
    expect(went(load([ravi("2026-06-30")], [])).notes).toEqual([]);
  });

  it("knows whom this same reading loaded before, even where the school has changed them since", () => {
    const out = went(load([listed("s1", "Anita Sharma", { email: "a@sunrise.test" }), listed("s2", "Farah Khan")], [held("r1", "Anita Kapoor", { email: "ak@sunrise.test" })], new Map([["s1", "r1"]])));
    expect(out.added).toEqual(["s2"]);
    expect(out.there).toEqual({ s1: "r1" });
  });

  it("says when someone is another kind of staff in Rahat, or has left", () => {
    const out = went(
      load([listed("s1", "Kiran Das", { kind: "accounts" }), listed("s2", "Anita Sharma"), listed("s3", "Ravi Kumar", { left_on: "2026-06-30" })], [
        held("r1", "Kiran Das"),
        held("r2", "Anita Sharma", { leftOn: "2026-11-27" }),
        held("r3", "Ravi Kumar", { leftOn: "2026-06-30" }),
      ]),
    );
    expect(out.notes).toEqual([LIST_WORDS.already("staff list", 3, "staff"), LIST_WORDS.otherKind("Kiran Das", "Teacher", "Accounts"), LIST_WORDS.left("Anita Sharma")]);
    // On her last day she has not left yet.
    expect(went(load([listed("s2", "Anita Sharma")], [held("r2", "Anita Sharma", { leftOn: TODAY })])).notes).toEqual([LIST_WORDS.already("staff list", 1, "staff")]);
  });
});

describe("the student list's session and Classes against the school's", () => {
  const list = { id: "2026-27", name: "2026-27", starts_on: "2026-04-01", ends_on: "2027-03-31" };

  it("is the school's session of the same name, or of the same days under another name, or a new one", () => {
    const days = { startsOn: "2026-04-01", endsOn: "2027-03-31" };
    expect(sessionHeld(list, [{ id: "x", name: "2026-27", ...days }])).toEqual({ ok: true, id: "x" });
    expect(sessionHeld(list, [{ id: "x", name: "Session 2026", ...days }])).toEqual({ ok: true, id: "x" });
    expect(sessionHeld(list, [{ id: "x", name: "2025-26", startsOn: "2025-04-01", endsOn: "2026-03-31" }])).toEqual({ ok: true, id: null });
  });

  it("applies nothing when the school's session of that name runs over other days", () => {
    expect(sessionHeld(list, [{ id: "x", name: "2026-27", startsOn: "2026-04-01", endsOn: "2027-03-15" }])).toEqual({
      ok: false,
      why: LIST_WORDS.sessionDays("2026-27", "1 April 2026 to 31 March 2027", "1 April 2026 to 15 March 2027"),
    });
  });

  const cls = (id: string, name: string, short_name: string, level: number | null) => ({ id, name, short_name, level, order: 1 });
  const has = (id: string, name: string, shortName: string, level: number | null): ClassHeld => ({ id, name, shortName, level });

  it("is the school's Class by its name, its short name, or the one Class of its year: Class VIII is the school's Class 8", () => {
    const ids = classesHeld(
      [cls("viii", "Class VIII", "VIII", 8), cls("nur", "nursery", "NUR", -2), cls("lkg", "Lower KG", "LKG", null), cls("iv", "Class IV", "IV", 4)],
      [has("8", "Class 8", "8", 8), has("n", "Nursery", "N", -2), has("l", "Junior KG", "lkg", -1)],
    );
    expect(Object.fromEntries(ids)).toEqual({ viii: "8", nur: "n", lkg: "l" });
  });

  it("does not guess by the year where the school has two Classes of it", () => {
    expect(classesHeld([cls("xi", "Class XI", "XI", 11)], [has("s", "XI Science", "XI Sci", 11), has("c", "XI Commerce", "XI Com", 11)]).size).toBe(0);
  });

  it("puts each new Class where Classes & Sections would, and leaves the school's own order alone", () => {
    const now = [has("viii", "Class VIII", "VIII", 8), has("nur", "Nursery", "Nur", -2), has("iv", "Class IV", "IV", 4), has("vi", "Class VI", "VI", 6), has("day", "Day care", "Day", null)];
    expect(orderWithAdded(now, new Set(["viii", "nur", "iv"]))).toEqual(["viii", "nur", "iv", "vi", "day"]);
    const inOrder = [has("nur", "Nursery", "Nur", -2), has("iv", "Class IV", "IV", 4), has("vi", "Class VI", "VI", 6), has("viii", "Class VIII", "VIII", 8), has("day", "Day care", "Day", null)];
    expect(orderWithAdded([inOrder[1]!, inOrder[2]!, inOrder[3]!, inOrder[4]!, inOrder[0]!], new Set(["iv", "viii"]))).toEqual(["nur", "iv", "vi", "viii", "day"]);
  });
});

describe("the student list against the children Rahat has", () => {
  type Row = { id: string; name: string; section: string; no?: string; dob?: string; admitted?: string; from?: string; parent?: { name: string; phone?: string; email?: string } };
  /** A list for 2026-27 with Class VIII (Sections A and B) and Class IV (Section A). */
  const list = (...rows: Row[]): StudentRecords =>
    ({
      session: { id: "2026-27", name: "2026-27", starts_on: "2026-04-01", ends_on: "2027-03-31" },
      classes: [
        { id: "iv", name: "Class IV", short_name: "IV", level: 4, order: 1 },
        { id: "viii", name: "Class VIII", short_name: "VIII", level: 8, order: 2 },
      ],
      sections: [
        { id: "iv-a", session: "2026-27", class: "iv", name: "A" },
        { id: "viii-a", session: "2026-27", class: "viii", name: "A" },
        { id: "viii-b", session: "2026-27", class: "viii", name: "B" },
      ],
      children: rows.map((r) => ({ id: r.id, full_name: r.name, admission_no: r.no, date_of_birth: r.dob, admitted_on: r.admitted ?? "2024-04-01", class_on_admission: r.section.split("-")[0] })),
      places: rows.map((r) => ({ id: `p-${r.id}`, child: r.id, session: "2026-27", section: r.section, from: r.from ?? "2026-04-01" })),
      guardians: rows.flatMap((r) => (r.parent ? [{ id: `g-${r.id}`, full_name: r.parent.name, phone: r.parent.phone, email: r.parent.email }] : [])),
      guardian_links: rows.flatMap((r) => (r.parent ? [{ id: `l-${r.id}`, child: r.id, guardian: `g-${r.id}`, relation: "father" }] : [])),
    }) as unknown as StudentRecords;
  const child = (id: string, name: string, over: Partial<ChildHeld> = {}): ChildHeld => ({ id, name, number: null, bornOn: null, section: null, admission: { id: `a-${id}`, admittedOn: "2024-04-01" }, ...over });
  /** The school with Class VIII, its Section A and these children, in 2026-27. */
  const school = (children: ChildHeld[] = [], over: Partial<SchoolHeld> = {}): SchoolHeld => ({
    session: "S26",
    classes: [{ id: "C8", name: "Class VIII", shortName: "VIII", level: 8 }],
    sections: [{ id: "S8A", classId: "C8", name: "A" }],
    children,
    parents: [],
    ...over,
  });
  const empty: SchoolHeld = { session: null, classes: [], sections: [], children: [], parents: [] };
  const load = (records: StudentRecords, held: SchoolHeld, loaded = none, parentsLoaded = none) =>
    studentsToLoad(records, held, new Map(records.children.flatMap((c) => (c.admission_no ? [[c.id, c.admission_no] as const] : []))), loaded, parentsLoaded, TODAY);
  const went = (out: ReturnType<typeof load>) => {
    if (!out.ok) throw new Error(out.why);
    const ids = (kind: string) => (out.records[kind] ?? []).map((r) => (r as { id: string }).id);
    return { classes: ids("classes"), sections: ids("sections"), children: ids("children"), places: ids("places"), guardians: ids("guardians"), links: ids("guardian_links"), there: Object.fromEntries(out.there), notes: out.notes, known: out.known };
  };

  it("loads a whole list into a school with nothing in it, with only the Sections its children are in", () => {
    const out = went(load(list({ id: "c1", name: "Aarav Sharma", section: "viii-a", parent: { name: "Rajesh Sharma", phone: "9810000101" } }), empty));
    expect(out).toMatchObject({ classes: ["viii"], sections: ["viii-a"], children: ["c1"], places: ["p-c1"], guardians: ["g-c1"], links: ["l-c1"], there: {}, notes: [] });
  });

  it("adds nothing at all where every child is there already", () => {
    const records = list({ id: "c1", name: "Aarav Sharma", no: "101", section: "viii-a" });
    const out = load(records, school([child("r1", "Aarav Sharma", { number: "101", section: "S8A" })]));
    expect(out).toMatchObject({ ok: true, records: {}, notes: [LIST_WORDS.already("student list", 1, "children")] });
  });

  it("leaves a child who is there as they are, and says where their Section, number or name differs", () => {
    const records = list(
      { id: "c1", name: "Aarav Sharma", no: "101", section: "viii-b" },
      { id: "c2", name: "Diya Verma", no: "202", dob: "2013-08-11", section: "viii-a" },
      { id: "c3", name: "Kabir Verma", no: "103", section: "viii-a" },
    );
    const out = went(
      load(
        records,
        school([
          child("r1", "Aarav Sharma", { number: "101", section: "S8A" }),
          child("r2", "Diya Verma", { number: "102", bornOn: "2013-08-11", section: "S8A" }),
          child("r3", "Kabir S Verma", { number: "103", section: "S8A" }),
        ]),
      ),
    );
    expect(out.children).toEqual([]);
    expect(out.there).toEqual({ c1: "r1", c2: "r2", c3: "r3" });
    expect(out.notes).toEqual([
      LIST_WORDS.already("student list", 3, "children"),
      LIST_WORDS.section("Aarav Sharma", "VIII-A", "VIII-B"),
      LIST_WORDS.otherNumber("Diya Verma", "102", "202"),
      LIST_WORDS.otherName("Kabir Verma", "Kabir S Verma", "admission number"),
    ]);
  });

  it("tells two children of one name apart by their dates of birth, and by their Sections where one has none", () => {
    const twoAaravs = list({ id: "c1", name: "Aarav Sharma", dob: "2013-05-02", section: "viii-a" }, { id: "c2", name: "Aarav Sharma", dob: "2017-01-20", section: "iv-a" });
    expect(went(load(twoAaravs, school([child("r1", "Aarav Sharma", { bornOn: "2017-01-20", section: "S8A" })])))).toMatchObject({ children: ["c1"], there: { c2: "r1" } });
    expect(went(load(list({ id: "c1", name: "Aarav Sharma", section: "viii-a" }), school([child("r1", "Aarav Sharma", { section: "S8A" })])))).toMatchObject({ children: [], there: { c1: "r1" } });
  });

  it("applies nothing, naming the child, when it cannot tell whether they are already in the school", () => {
    const unsure = { ok: false, why: LIST_WORDS.unsureChildren(["Aarav Sharma"]) };
    // In another Section with nothing else to go by; and in the same Section under another number with no date of birth.
    expect(load(list({ id: "c1", name: "Aarav Sharma", section: "iv-a" }), school([child("r1", "Aarav Sharma", { section: "S8A" })]))).toEqual(unsure);
    expect(load(list({ id: "c1", name: "Aarav Sharma", no: "101", section: "viii-a" }), school([child("r1", "Aarav Sharma", { number: "909", section: "S8A" })]))).toEqual(unsure);
  });

  it("applies nothing when a number on the list is another child's in Rahat, unless their names or dates of birth agree", () => {
    const listed = (name: string, dob?: string) => list({ id: "c1", name, no: "101", dob, section: "viii-a" });
    const there = (name: string, bornOn: string | null = null) => school([child("r1", name, { number: "101", bornOn, section: "S8A" })]);
    const unsure = (name: string) => ({ ok: false, why: LIST_WORDS.unsureChildren([name]) });
    expect(load(listed("Tara Nair"), there("Aarav Sharma"))).toEqual(unsure("Tara Nair"));
    expect(load(listed("Aarav Sharma Junior", "2017-01-20"), there("Aarav Sharma", "2013-05-02"))).toEqual(unsure("Aarav Sharma Junior"));
    expect(went(load(listed("Aarav Verma", "2013-05-02"), there("Aarav Sharma", "2013-05-02"))).there).toEqual({ c1: "r1" });
  });

  it("knows a child whose name has a full stop in Rahat, and the Section A Rose the list writes A-Rose", () => {
    const records = list({ id: "c1", name: "S Kumar", dob: "2013-05-02", section: "viii-a" }, { id: "c2", name: "Vihaan Sharma", section: "viii-a" });
    records.sections[1]!.name = "A-Rose";
    const out = went(load(records, school([child("r1", "S. Kumar", { bornOn: "2013-05-02", section: "S8A" })], { sections: [{ id: "S8A", classId: "C8", name: "A Rose" }] })));
    expect(out).toMatchObject({ children: ["c2"], there: { c1: "r1" }, notes: [LIST_WORDS.already("student list", 1, "children")] });
    expect(out.known.sections!.get("viii-a")).toBe("S8A");
  });

  it("does not add the Class a child already in Rahat first joined, long ago", () => {
    const records = list({ id: "c1", name: "Aarav Sharma", no: "101", section: "viii-a" });
    records.children[0]!.class_on_admission = "iv";
    expect(went(load(records, school([child("r1", "Aarav Sharma", { number: "101" })])))).toMatchObject({ children: ["c1"], places: ["p-c1"], classes: ["viii"] });
  });

  it("gives a child who is in Rahat without a Section this session only their place", () => {
    const records = list({ id: "c1", name: "Aarav Sharma", no: "101", section: "viii-a", parent: { name: "Rajesh Sharma", phone: "9810000101" } });
    const out = load(records, school([child("r1", "Aarav Sharma", { number: "101", admission: { id: "a1", admittedOn: "2026-06-15" } })]));
    const got = went(out);
    // No second parent link: the family's record is the school's own.
    expect(got).toMatchObject({ children: ["c1"], places: ["p-c1"], guardians: [], links: [], there: { c1: "r1" } });
    expect(got.known.children!.get("c1")).toBe("r1");
    expect(got.known.admissions!.get("c1")).toBe("a1");
    // From the day they were admitted, not from the first day of the session.
    expect(out.ok && out.records.places).toMatchObject([{ from: "2026-06-15" }]);
  });

  it("does not put back a child who has left the school, and says so", () => {
    const out = went(load(list({ id: "c1", name: "Aarav Sharma", no: "101", section: "viii-a" }), school([child("r1", "Aarav Sharma", { number: "101", admission: null })])));
    expect(out).toMatchObject({ children: [], places: [], notes: [LIST_WORDS.already("student list", 1, "children"), LIST_WORDS.left("Aarav Sharma")] });
  });

  it("holds back a child who joins tomorrow, with her parent and her Section, and brings in one who joins today", () => {
    const records = list(
      { id: "c1", name: "Meher Gill", section: "iv-a", admitted: "2026-11-29", from: "2026-11-29", parent: { name: "Harpreet Gill", phone: "9810000105" } },
      { id: "c2", name: "Vihaan Sharma", section: "viii-a", admitted: TODAY, from: TODAY },
    );
    expect(went(load(records, empty))).toMatchObject({
      classes: ["viii"],
      sections: ["viii-a"],
      children: ["c2"],
      guardians: [],
      notes: [LIST_WORDS.waiting("student list", ["Meher Gill (29 November 2026)"])],
    });
  });

  it("joins a new child to the parent the school already has, by the name and the same phone or email, and to no one else", () => {
    const parents = [
      { id: "P1", name: "Rajesh Sharma", phone: "+919810000101", email: null },
      { id: "P2", name: "Sunil Verma", phone: "9810000102", email: null },
    ];
    const records = list(
      { id: "c1", name: "Vihaan Sharma", section: "viii-a", parent: { name: "Rajesh Sharma", phone: "9810000101" } },
      { id: "c2", name: "Tara Verma", section: "viii-a", parent: { name: "Sunil Verma", phone: "9899999999" } },
    );
    const out = went(load(records, school([], { parents })));
    expect(out.guardians).toEqual(["g-c1", "g-c2"]);
    expect(Object.fromEntries(out.known.guardians!)).toEqual({ "g-c1": "P1" });
  });

  it("never joins a new child to a parent by a phone that others carry, or where the other contact differs", () => {
    const rajesh = { id: "P1", name: "Rajesh Sharma", phone: "9810000000", email: null as string | null };
    const vihaan = (parent: Row["parent"]) => ({ id: "c1", name: "Vihaan Sharma", section: "viii-a", parent });
    const joined = (records: StudentRecords, parents: SchoolHeld["parents"]) => {
      const out = went(load(records, school([], { parents })));
      return { joined: Object.fromEntries(out.known.guardians!), notes: out.notes };
    };
    const again = { joined: {}, notes: [LIST_WORDS.parentAgain(["Rajesh Sharma"])] };
    const same = { name: "Rajesh Sharma", phone: "9810000000" };
    // The school's own number, which another family in Rahat has too, or another row of the list.
    expect(joined(list(vihaan(same)), [rajesh, { id: "P2", name: "Sunil Verma", phone: "9810000000", email: null }])).toEqual(again);
    expect(joined(list(vihaan(same), { id: "c2", name: "Tara Verma", section: "viii-a", parent: { name: "Sunil Verma", phone: "9810000000" } }), [rajesh])).toEqual(again);
    // The same phone and another email.
    expect(joined(list(vihaan({ ...same, email: "rajesh@home.test" })), [{ ...rajesh, email: "other@home.test" }])).toEqual(again);
    // Unless this same reading brought him in before, with a brother or sister.
    expect(went(load(list(vihaan(same)), school([], { parents: [rajesh, { id: "P2", name: "Sunil Verma", phone: "9810000000", email: null }] }), none, new Map([["g-c1", "P1"]]))).notes).toEqual([]);
    // Two fathers of the name the list keeps apart, who could both be him.
    expect(
      joined(list(vihaan({ ...same, email: "a@home.test" }), { id: "c2", name: "Tara Sharma", section: "viii-a", parent: { ...same, email: "b@home.test" } }), [rajesh]),
    ).toEqual({ joined: {}, notes: [LIST_WORDS.parentAgain(["Rajesh Sharma", "Rajesh Sharma"])] });
  });
});

describe("the line for what a list added", () => {
  it("names each kind it added and nothing else", () => {
    expect(addedLine("staff list", { staff: 1 }, null)).toBe("Added from the staff list: 1 member of staff");
    expect(addedLine("student list", { sessions: 1, classes: 2, sections: 3, children: 3, places: 3, guardians: 2 }, "2026-27")).toBe(
      "Added from the student list: the session 2026-27, 2 Classes, 3 Sections, 3 children and 2 parents",
    );
    expect(addedLine("student list", { places: 1 }, "2026-27")).toBe("Added from the student list: a place in a Section for 1 child already in Rahat");
    expect(addedLine("student list", {}, "2026-27")).toBeNull();
  });
});
