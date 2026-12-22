import { describe, expect, it } from "vitest";
import {
  LIST_WORDS,
  addedLine,
  classesHeld,
  orderWithAdded,
  sessionHeld,
  staffToLoad,
  studentsToLoad,
  type Child,
  type ChildHeld,
  type ClassHeld,
  type LoadedBefore,
  type ParentHeld,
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
  const load = (list: StaffRecord[], school: StaffMember[], loaded = none, takenOut: StaffMember[] = []) => staffToLoad(list, school, loaded, takenOut, TODAY, kindName);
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

  it("asks about the one Ravi Kumar in Rahat when he shares the office's email with colleagues and his phone there is another", () => {
    const office = { email: "office@sunrise.test" };
    const ravi = (id: string, phone: string) => listed(id, "Ravi Kumar", { ...office, phone });
    const inRahat = [held("r1", "Ravi Kumar", { ...office, phone: "9810000502" })];
    expect(load([ravi("s1", "9810000501"), listed("s2", "Asha Rao", office)], inRahat)).toEqual({ ok: false, why: LIST_WORDS.unsureStaff(["Ravi Kumar"]) });
    expect(load([ravi("s1", "9810000501")], [...inRahat, held("r2", "Asha Rao", office)])).toEqual({ ok: false, why: LIST_WORDS.unsureStaff(["Ravi Kumar"]) });
    // Two of the name on the list, one with his phone: he is that one, and the other is new, whichever comes first.
    expect(went(load([ravi("s1", "9810000501"), ravi("s2", "9810000502")], inRahat))).toMatchObject({ added: ["s1"], there: { s2: "r1" } });
    expect(went(load([ravi("s2", "9810000502"), ravi("s1", "9810000501")], inRahat))).toMatchObject({ added: ["s1"], there: { s2: "r1" } });
    // With no phone on either side there is one Ravi Kumar at the office on both, and he is the same.
    expect(went(load([listed("s1", "Ravi Kumar", office), listed("s2", "Asha Rao", office)], [held("r1", "Ravi Kumar", office)]))).toMatchObject({ added: ["s2"], there: { s1: "r1" } });
    // A colleague this same reading loaded before still shares it.
    expect(load([ravi("s1", "9810000501"), listed("s2", "Asha Rao", office)], [...inRahat, held("r2", "Asha Rao", office)], new Map([["s2", "r2"]]))).toEqual({
      ok: false,
      why: LIST_WORDS.unsureStaff(["Ravi Kumar"]),
    });
  });

  it("says when the phone of someone it knows by his name and his own email is not the one in Rahat", () => {
    const own = { email: "ravi@sunrise.test" };
    const out = went(load([listed("s1", "Ravi Kumar", { ...own, phone: "9810000501" })], [held("r1", "Ravi Kumar", { ...own, phone: "9810000502" })]));
    expect(out).toEqual({ added: [], there: { s1: "r1" }, notes: [LIST_WORDS.already("staff list", 1, "staff"), LIST_WORDS.otherPhone("Ravi Kumar")] });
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
    expect(out.notes).toContain(LIST_WORDS.otherName("Anita Sharma", "Anita Kapoor", null));
  });

  it("does not add again, and does not count as there, someone it loaded before whom the school has taken out since", () => {
    const list = [listed("s1", "Anita Sharma"), listed("s2", "Kiran Das")];
    const before = new Map([["s1", "gone"], ["s2", "r2"]]);
    expect(went(load(list, [held("r2", "Kiran Das")], before))).toEqual({
      added: [],
      there: { s2: "r2" },
      notes: [LIST_WORDS.already("staff list", 1, "staff"), LIST_WORDS.removed("staff list", ["Anita Sharma"])],
    });
    // Put in again by the admin, she is there.
    expect(went(load(list, [held("r2", "Kiran Das"), held("r9", "Anita Sharma")], before))).toEqual({ added: [], there: { s1: "r9", s2: "r2" }, notes: [LIST_WORDS.already("staff list", 2, "staff")] });
  });

  it("does not add someone whom another list of the plan brought in and the school has taken out since", () => {
    const tina = held("gone", "Tina Bose", { email: "tina@sunrise.test" });
    const list = [listed("s1", "Tina Bose", { email: "tina@sunrise.test" }), listed("s2", "Kiran Das")];
    expect(went(load(list, [], none, [tina]))).toEqual({ added: ["s2"], there: {}, notes: [LIST_WORDS.removed("staff list", ["Tina Bose"])] });
    // Put in again by the admin, she is there; and someone else of her name, with an email and a phone of her own, is new.
    expect(went(load(list, [held("r9", "Tina Bose")], none, [tina]))).toMatchObject({ added: ["s2"], there: { s1: "r9" }, notes: [LIST_WORDS.already("staff list", 1, "staff")] });
    const other = listed("s1", "Tina Bose", { email: "tina.b@sunrise.test", phone: "9810000002" });
    expect(went(load([other], [], none, [{ ...tina, phone: "9810000001" }]))).toEqual({ added: ["s1"], there: {}, notes: [] });
    // Where nothing tells the two apart, she is not added and the team is told; the rest of the plan goes on.
    expect(went(load([other, list[1]!], [], none, [tina]))).toEqual({ added: ["s2"], there: {}, notes: [LIST_WORDS.maybeRemoved("staff list", ["Tina Bose"])] });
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
      why: LIST_WORDS.sessionDays("student list", "2026-27", "1 April 2026 to 31 March 2027", "1 April 2026 to 15 March 2027"),
    });
  });

  const cls = (id: string, name: string, short_name: string, level: number | null) => ({ id, name, short_name, level, order: 1 });
  const has = (id: string, name: string, shortName: string, level: number | null): ClassHeld => ({ id, name, shortName, level });

  const match = (listed: ReturnType<typeof cls>[], school: ClassHeld[], loaded = none) => {
    const { ids, unsure } = classesHeld(listed, school, loaded);
    return { ids: Object.fromEntries(ids), unsure: Object.fromEntries(unsure) };
  };

  it("is the school's Class by its name, or where both are plain names of one Class: Class VIII is the school's Class 8, and Lower KG its Junior KG", () => {
    expect(
      match(
        [cls("viii", "Class VIII", "VIII", 8), cls("nur", "nursery", "NUR", -2), cls("lkg", "Lower KG", "LKG", null), cls("iv", "Class IV", "IV", 4), cls("sci", "Class XI Science", "XI Sci", 11)],
        [has("8", "Class 8", "8", 8), has("n", "Nursery", "N", -2), has("l", "Junior KG", "JKG", -1), has("s", "XI Science", "XI S", 11)],
      ),
    ).toEqual({ ids: { viii: "8", nur: "n", lkg: "l", sci: "s" }, unsure: {} });
  });

  it("does not take Class XI for the school's XI Science, nor XI Commerce for a Class with its short name: the Rahat team is asked", () => {
    const science = has("s", "XI Science", "XI", 11);
    expect(match([cls("xi", "Class XI", "XI", 11)], [science])).toEqual({ ids: {}, unsure: { xi: ["XI Science"] } });
    expect(match([cls("com", "XI Commerce", "XI", 11)], [science])).toEqual({ ids: {}, unsure: { com: ["XI Science"] } });
    // The short name alone, where neither has a year to go by.
    expect(match([cls("m", "Montessori Senior", "MS", null)], [has("o", "Mother's Section", "ms", null)])).toEqual({ ids: {}, unsure: { m: ["Mother's Section"] } });
    expect(match([cls("xi", "Class XI", "XI", 11)], [has("s", "XI Science", "XI Sci", 11), has("c", "XI Commerce", "XI Com", 11)])).toEqual({ ids: {}, unsure: { xi: ["XI Science", "XI Commerce"] } });
    expect(match([cls("sci", "XI Science", "XI Sci", 11), cls("com", "XI Commerce", "XI Com", 11)], [has("11", "Class XI", "XI", 11)])).toEqual({ ids: {}, unsure: { sci: ["Class XI"], com: ["Class XI"] } });
  });

  it("asks which when a listed Class reads as two of the school's, whatever their year and short name", () => {
    const unsure = { ids: {}, unsure: { viii: ["Class 8", "8th"] } };
    expect(match([cls("viii", "Class VIII", "VIII", 8)], [has("a", "Class 8", "8", 8), has("b", "8th", "8 New", 8)])).toEqual(unsure);
    expect(match([cls("viii", "Class VIII", "VIII", 8)], [has("a", "Class 8", "Eight", null), has("b", "8th", "8 New", null)])).toEqual(unsure);
  });

  it("adds XI Commerce beside the school's XI Science where the list has both", () => {
    expect(match([cls("sci", "XI Science", "XI Sci", 11), cls("com", "XI Commerce", "XI Com", 11)], [has("s", "XI Science", "XI Sci", 11)])).toEqual({ ids: { sci: "s" }, unsure: {} });
  });

  it("knows a Class this same reading loaded before, whatever the school calls it now", () => {
    expect(match([cls("viii", "Class VIII", "VIII", 8)], [has("8", "Eighth Rose", "8R", null)], new Map([["viii", "8"]]))).toEqual({ ids: { viii: "8" }, unsure: {} });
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
      sharedContacts: [],
    }) as unknown as StudentRecords;
  const child = (id: string, name: string, over: Partial<ChildHeld> = {}): ChildHeld => ({
    id,
    name,
    number: null,
    bornOn: null,
    section: null,
    admission: { id: `a-${id}`, admittedOn: "2024-04-01", leftOn: null },
    hasParent: true,
    ...over,
  });
  /** A parent the school has, who does not sign in unless said. */
  const parent = (id: string, name: string, over: Partial<ParentHeld> = {}): ParentHeld => ({ id, name, phone: null, email: null, signIn: null, changedByFamily: false, ...over });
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
  const load = (records: StudentRecords, held: SchoolHeld, loaded: Partial<LoadedBefore> = {}, takenOut: Child[] = []) =>
    studentsToLoad(
      records,
      held,
      new Map(records.children.flatMap((c) => (c.admission_no ? [[c.id, c.admission_no] as const] : []))),
      { children: none, guardians: none, classes: none, sections: none, ...loaded },
      takenOut,
      TODAY,
    );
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

  it("says when the date of birth of a child it knows by name and number is not the one in Rahat", () => {
    const out = went(load(list({ id: "c1", name: "Aarav Sharma", no: "101", dob: "2013-05-02", section: "viii-a" }), school([child("r1", "Aarav Sharma", { number: "101", bornOn: "2013-02-05", section: "S8A" })])));
    expect(out).toMatchObject({ children: [], there: { c1: "r1" }, notes: [LIST_WORDS.already("student list", 1, "children"), LIST_WORDS.otherBirth("Aarav Sharma")] });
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
    const out = load(records, school([child("r1", "Aarav Sharma", { number: "101", admission: { id: "a1", admittedOn: "2026-06-15", leftOn: null } })]));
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

  it("does not add again a child it loaded before who was entered by mistake or taken out since, and gives a place to one entered again by hand", () => {
    const records = list({ id: "c1", name: "Aarav Sharma", section: "viii-a", dob: "2013-05-02" }, { id: "c2", name: "Diya Verma", section: "viii-a" });
    const loaded = { children: new Map([["c1", "gone"], ["c2", "r2"]]) };
    const diya = child("r2", "Diya Verma", { section: "S8A" });
    expect(went(load(records, school([diya]), loaded))).toMatchObject({
      children: [],
      places: [],
      there: { c2: "r2" },
      notes: [LIST_WORDS.already("student list", 1, "children"), LIST_WORDS.removed("student list", ["Aarav Sharma"])],
    });
    const again = went(load(records, school([diya, child("r9", "Aarav Sharma", { bornOn: "2013-05-02" })]), loaded));
    // A place of its own: the one loaded before was the first record's.
    expect(again).toMatchObject({ children: ["c1"], places: ["p-c1/r9"], there: { c1: "r9", c2: "r2" }, notes: [LIST_WORDS.already("student list", 2, "children")] });
    expect(again.known.children!.get("c1")).toBe("r9");
  });

  it("does not add a child whom another list of the plan brought in and the school has taken out since", () => {
    const records = list({ id: "c1", name: "Advik Rao", no: "191", dob: "2017-05-19", section: "viii-a", parent: { name: "Mohan Rao", phone: "9810000107" } }, { id: "c2", name: "Diya Verma", section: "viii-a" });
    const advik: Child = { id: "gone", name: "Advik Rao", number: "191", bornOn: "2017-05-19", section: null };
    expect(went(load(records, school(), {}, [advik]))).toMatchObject({ children: ["c2"], places: ["p-c2"], guardians: [], there: {}, notes: [LIST_WORDS.removed("student list", ["Advik Rao"])] });
    // Entered again by hand, he is there and gets his place; another Advik Rao, born on another day under another number, is new.
    expect(went(load(records, school([child("r9", "Advik Rao", { number: "191" })]), {}, [advik]))).toMatchObject({ children: ["c1", "c2"], there: { c1: "r9" }, notes: [LIST_WORDS.already("student list", 1, "children")] });
    expect(went(load(records, school(), {}, [{ ...advik, number: "77", bornOn: "2015-01-01" }]))).toMatchObject({ children: ["c1", "c2"], notes: [] });
    // Where nothing tells the two apart, he is not added and the team is told; the rest of the plan goes on.
    expect(went(load(records, school(), {}, [{ ...advik, number: null, bornOn: null }]))).toMatchObject({ children: ["c2"], notes: [LIST_WORDS.maybeRemoved("student list", ["Advik Rao"])] });
  });

  it("tells the day a child leaves when it is still ahead, and gives a child without a Section a place up to that day", () => {
    const records = list({ id: "c1", name: "Aarav Sharma", no: "101", section: "viii-a" });
    const leaving = (leftOn: string, over: Partial<ChildHeld> = {}) => school([child("r1", "Aarav Sharma", { number: "101", admission: { id: "a1", admittedOn: "2024-04-01", leftOn }, ...over })]);
    const said = [LIST_WORDS.already("student list", 1, "children"), LIST_WORDS.leaves("Aarav Sharma", "31 December 2026")];
    const out = load(records, leaving("2026-12-31"));
    expect(went(out)).toMatchObject({ children: ["c1"], places: ["p-c1"], notes: said });
    expect(out.ok && out.records.places).toMatchObject([{ from: "2026-04-01", to: "2026-12-31", ended_as: "withdrawn" }]);
    expect(went(load(records, leaving("2026-12-31", { section: "S8A" })))).toMatchObject({ children: [], places: [], notes: said });
    // A last day beyond the session's: the place is up to the session's own last day.
    const beyond = load(records, leaving("2027-05-31"));
    expect(beyond.ok && beyond.records.places).toMatchObject([{ to: "2027-03-31" }]);
    // The place would begin after the last day: there is none to give, today or later.
    records.places[0]!.from = "2027-01-04";
    expect(went(load(records, leaving("2026-12-31")))).toMatchObject({ children: [], places: [], notes: said });
  });

  it("says a child is in Rahat and only the place waits, when the list is for a session still to begin", () => {
    const records = list({ id: "c1", name: "Aarav Sharma", no: "101", section: "viii-a", from: "2027-04-01" }, { id: "c2", name: "Tara Nair", section: "viii-a", admitted: "2027-04-01", from: "2027-04-01" });
    records.session = { id: "2027-28", name: "2027-28", starts_on: "2027-04-01", ends_on: "2028-03-31" };
    expect(went(load(records, school([child("r1", "Aarav Sharma", { number: "101" })])))).toMatchObject({
      children: [],
      there: { c1: "r1" },
      notes: [
        LIST_WORDS.already("student list", 1, "children"),
        LIST_WORDS.placeWaits("2027-28", ["Aarav Sharma (1 April 2027)"]),
        LIST_WORDS.waiting("student list", ["Tara Nair (1 April 2027)"]),
      ],
    });
  });

  it("names a child already in Rahat with no parent there, when the list gives one", () => {
    const father = { name: "Rajesh Sharma", phone: "9810000101" };
    const records = list(
      { id: "c1", name: "Aarav Sharma", no: "101", section: "viii-a", parent: father },
      { id: "c2", name: "Diya Verma", no: "102", section: "viii-a", parent: father },
      { id: "c3", name: "Kabir Verma", no: "103", section: "viii-a" },
    );
    const alone = { section: "S8A", hasParent: false };
    const out = went(load(records, school([child("r1", "Aarav Sharma", { number: "101", ...alone }), child("r2", "Diya Verma", { number: "102", section: "S8A" }), child("r3", "Kabir Verma", { number: "103", ...alone })])));
    expect(out.notes).toEqual([LIST_WORDS.already("student list", 3, "children"), LIST_WORDS.noParent(["Aarav Sharma"])]);
  });

  it("applies nothing when it cannot tell which of the school's Classes children go into, and asks nothing about a Class nobody goes into", () => {
    const records = list({ id: "c1", name: "Aarav Sharma", section: "viii-a" });
    const science = school([], { classes: [{ id: "C8", name: "VIII Science", shortName: "VIII", level: 8 }], sections: [] });
    const ask = { ok: false, why: LIST_WORDS.unsureClasses([{ onList: "Class VIII", inRahat: ["VIII Science"] }]) };
    expect(load(records, science)).toEqual(ask);
    // An Aarav Sharma of that Class cannot be told apart until the Class is settled, so the Class is what is asked.
    expect(load(records, { ...science, children: [child("r1", "Aarav Sharma")] })).toEqual(ask);
    records.classes[0]!.name = "IV Rose";
    expect(went(load(records, school([], { classes: [{ id: "C8", name: "Class VIII", shortName: "VIII", level: 8 }, { id: "C4", name: "Class IV", shortName: "IV", level: 4 }] })))).toMatchObject({ children: ["c1"], classes: ["viii"] });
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
    const parents = [parent("P1", "Rajesh Sharma", { phone: "+919810000101" }), parent("P2", "Sunil Verma", { phone: "9810000102" })];
    const records = list(
      { id: "c1", name: "Vihaan Sharma", section: "viii-a", parent: { name: "Rajesh Sharma", phone: "9810000101" } },
      { id: "c2", name: "Tara Verma", section: "viii-a", parent: { name: "Sunil Verma", phone: "9899999999" } },
    );
    const out = went(load(records, school([], { parents })));
    expect(out.guardians).toEqual(["g-c1", "g-c2"]);
    expect(Object.fromEntries(out.known.guardians!)).toEqual({ "g-c1": "P1" });
  });

  it("never joins a new child to a parent by a phone that others carry, or where the other contact differs", () => {
    const rajesh = parent("P1", "Rajesh Sharma", { phone: "9810000000" });
    const sunil = parent("P2", "Sunil Verma", { phone: "9810000000" });
    const vihaan = (parent: Row["parent"]) => ({ id: "c1", name: "Vihaan Sharma", section: "viii-a", parent });
    const joined = (records: StudentRecords, parents: SchoolHeld["parents"]) => {
      const out = went(load(records, school([], { parents })));
      return { joined: Object.fromEntries(out.known.guardians!), notes: out.notes };
    };
    const again = { joined: {}, notes: [LIST_WORDS.parentAgain(["Rajesh Sharma"])] };
    const same = { name: "Rajesh Sharma", phone: "9810000000" };
    // The school's own number, which another family in Rahat has too, or another row of the list.
    expect(joined(list(vihaan(same)), [rajesh, sunil])).toEqual(again);
    expect(joined(list(vihaan(same), { id: "c2", name: "Tara Verma", section: "viii-a", parent: { name: "Sunil Verma", phone: "9810000000" } }), [rajesh])).toEqual(again);
    // The same phone and another email.
    expect(joined(list(vihaan({ ...same, email: "rajesh@home.test" })), [{ ...rajesh, email: "other@home.test" }])).toEqual(again);
    // Unless this same reading brought him in before, with a brother or sister.
    expect(went(load(list(vihaan(same)), school([], { parents: [rajesh, sunil] }), { guardians: new Map([["g-c1", "P1"]]) })).notes).toEqual([]);
    // A number the list's own reader found on rows naming other people, one of them a row that did not fit.
    expect(joined({ ...list(vihaan(same)), sharedContacts: ["9810000000"] }, [rajesh])).toEqual(again);
    expect(joined({ ...list(vihaan({ name: "Rajesh Sharma", email: "office@agent.test" })), sharedContacts: ["office@agent.test"] }, [{ ...rajesh, email: "Office@agent.test" }])).toEqual(again);
    // Two fathers of the name the list keeps apart, who could both be him.
    expect(
      joined(list(vihaan({ ...same, email: "a@home.test" }), { id: "c2", name: "Tara Sharma", section: "viii-a", parent: { ...same, email: "b@home.test" } }), [rajesh]),
    ).toEqual({ joined: {}, notes: [LIST_WORDS.parentAgain(["Rajesh Sharma", "Rajesh Sharma"])] });
  });
});

describe("a parent who writes someone else's name and phone on their own record", () => {
  // Mr Sharma signs in and has called himself Priya Nair, with her phone; Tara Nair, her daughter, is new on the list.
  const joins = (mother: { phone?: string; email?: string }, parents: ParentHeld[]) => {
    const out = studentsToLoad(
      {
        session: { id: "2026-27", name: "2026-27", starts_on: "2026-04-01", ends_on: "2027-03-31" },
        classes: [{ id: "iv", name: "Class IV", short_name: "IV", level: 4, order: 1 }],
        sections: [{ id: "iv-a", session: "2026-27", class: "iv", name: "A" }],
        children: [{ id: "c1", full_name: "Tara Nair", admitted_on: "2026-04-01", class_on_admission: "iv" }],
        places: [{ id: "p-c1", child: "c1", session: "2026-27", section: "iv-a", from: "2026-04-01" }],
        guardians: [{ id: "g1", full_name: "Priya Nair", ...mother }],
        guardian_links: [{ id: "l1", child: "c1", guardian: "g1", relation: "mother" }],
        sharedContacts: [],
      } as unknown as StudentRecords,
      { session: null, classes: [], sections: [], children: [], parents },
      none,
      { children: none, guardians: none, classes: none, sections: none },
      [],
      TODAY,
    );
    if (!out.ok) throw new Error(out.why);
    return { joined: out.known.guardians!.get("g1") ?? null, told: out.notes.includes(LIST_WORDS.parentAgain(["Priya Nair"])) };
  };
  const record = (over: Partial<ParentHeld>): ParentHeld => ({ id: "P1", name: "Priya Nair", phone: "9810000777", email: null, signIn: null, changedByFamily: false, ...over });
  const phone = { phone: "9810000777" };
  const email = { email: "priya@home.test" };

  it("does not get her child: a parent who signs in is never known by a phone", () => {
    expect(joins(phone, [record({ signIn: { email: "rajesh@home.test" }, changedByFamily: true })])).toEqual({ joined: null, told: true });
    expect(joins(phone, [record({ signIn: { email: "rajesh@home.test" } })])).toEqual({ joined: null, told: true });
    expect(joins(phone, [record({ signIn: { email: null } })])).toEqual({ joined: null, told: true });
    // Nor on the record of the child's other parent, who does not sign in and which he can write on too.
    expect(joins(phone, [record({ changedByFamily: true })])).toEqual({ joined: null, told: true });
  });

  it("does not get her child by the email the school wrote on his record, when he signs in with another", () => {
    expect(joins(email, [record({ email: "priya@home.test", signIn: { email: "rajesh@home.test" } })])).toEqual({ joined: null, told: true });
    expect(joins({ ...email, ...phone }, [record({ signIn: { email: "rajesh@home.test" } })])).toEqual({ joined: null, told: true });
  });

  it("gets the child who is hers when the list has the very email she signs in with", () => {
    const priya = record({ signIn: { email: "Priya@home.test" }, changedByFamily: true });
    expect(joins(email, [priya])).toEqual({ joined: "P1", told: false });
    expect(joins({ ...email, ...phone }, [priya])).toEqual({ joined: "P1", told: false });
    // Not when someone of another name carries it as well, on their record or to sign in.
    expect(joins(email, [priya, record({ id: "P2", name: "Rajesh Sharma", phone: null, email: "priya@home.test" })])).toEqual({ joined: null, told: true });
    expect(joins(email, [record({ email: "priya@home.test" }), record({ id: "P2", name: "Rajesh Sharma", phone: null, signIn: { email: "priya@home.test" } })])).toEqual({ joined: null, told: true });
  });

  it("gets a child by the email the school keeps where nobody signs in, and by the phone where the family changed nothing", () => {
    expect(joins(email, [record({ email: "priya@home.test", changedByFamily: true })])).toEqual({ joined: "P1", told: false });
    expect(joins(phone, [record({})])).toEqual({ joined: "P1", told: false });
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
