import { describe, expect, it } from "vitest";
import { createMockSupabase, type CallRecord, type MockResponses } from "@/lib/test-utils/supabase-mock";
import { readSectionCards } from "./section-cards";

/**
 * A Section's report cards for a term (pull request 11, part a), with the
 * database mocked: the children placed in the Section today, by roll number;
 * each one's records kept apart from the others' though they are read
 * together; a child with no place during the term has no card; and the
 * reads ask for the Section's children in pieces and pages. How one card is
 * made from its records is cardRecordsOf's, tested in card-records.test.ts;
 * who may read which records is the database's, in the RLS suite.
 */

type Db = Parameters<typeof readSectionCards>[0];

const SCHOOL = "aaaaaaaa-0000-4000-8000-000000000001";
const SECTION = "bbbbbbbb-0000-4000-8000-000000000001";
const TERM = "11111111-0000-4000-8000-000000000001";
const AARAV = "22222222-0000-4000-8000-000000000001";
const DIYA = "22222222-0000-4000-8000-000000000002";
const NEW = "22222222-0000-4000-8000-000000000003";

const has = (chain: CallRecord[], method: string, ...args: unknown[]) =>
  chain.some((c) => c.method === method && args.every((a, i) => c.args[i] === a));

function responses(overrides: MockResponses = {}): MockResponses {
  return {
    "session_terms.select": { data: { id: TERM, name: "Term 1", starts_on: "2026-04-01", ends_on: "2026-09-30", session_id: "sess-1" } },
    "sections.select": (chain) =>
      has(chain, "maybeSingle")
        ? { data: { id: SECTION, name: "B", class_levels: { name: "Class 6", short_name: "6", standard_level: 6 } } }
        : { data: [{ id: SECTION, name: "B", class_levels: { name: "Class 6", short_name: "6" } }] },
    "enrollments.select": (chain) =>
      has(chain, "eq", "section_id", SECTION)
        ? {
            data: [
              { student_id: AARAV, roll_no: "4", students: { full_name: "Aarav Sharma", admission_no: "NG-0142" } },
              { student_id: DIYA, roll_no: "2", students: { full_name: "Diya Kapoor", admission_no: "NG-0150" } },
              { student_id: NEW, roll_no: null, students: { full_name: "Zoya Khan", admission_no: "NG-0201" } },
            ],
          }
        : {
            data: [
              { student_id: AARAV, section_id: SECTION, session_id: "sess-1", roll_no: "4", valid_from: "2026-04-01", valid_to: null },
              { student_id: AARAV, section_id: "sec-5b", session_id: "sess-0", roll_no: "7", valid_from: "2019-04-01", valid_to: "2026-03-31" },
              { student_id: DIYA, section_id: SECTION, session_id: "sess-1", roll_no: "2", valid_from: "2026-04-01", valid_to: null },
              // Joined after Term 1: no card for it.
              { student_id: NEW, section_id: SECTION, session_id: "sess-1", roll_no: null, valid_from: "2026-10-15", valid_to: null },
            ],
          },
    // NextGen came to Rahat at 10 AM on 15 July 2026, India's time: an older admission came from its old list (#1873).
    "schools.select": { data: { name: "NextGen Public School", created_at: "2026-07-15T04:30:00+00:00" } },
    "academic_sessions.select": { data: { name: "2026-27" } },
    "staff.select": { data: [{ full_name: "Anita Rao" }] },
    "responsibility_assignments.select": { data: [{ section_id: SECTION, valid_from: "2026-04-01", staff: { full_name: "Meena Iyer" } }] },
    "rpc.child_record": (chain) => {
      const id = (chain[0]!.args[0] as { p_student: string }).p_student;
      return { data: id === AARAV ? [{ student_id: AARAV, date_of_birth: "2014-03-12", father_name: "Rohit Sharma", mother_name: null }] : [] };
    },
    "student_guardians.select": { data: [{ student_id: DIYA, relation: "mother", is_primary_contact: true, guardians: { full_name: "Sunita Kapoor" } }] },
    "attendance.select": {
      data: [
        { student_id: AARAV, day: "2026-07-01", status: "present" },
        { student_id: AARAV, day: "2026-07-02", status: "absent" },
        { student_id: DIYA, day: "2026-07-01", status: "present" },
      ],
    },
    "subject_enrollments.select": {
      data: [
        { student_id: AARAV, teaching_group_id: "g-maths-6b", valid_from: "2026-04-01", valid_to: null, subjects: { id: "maths", name: "Mathematics" } },
        { student_id: DIYA, teaching_group_id: "g-maths-6b", valid_from: "2026-04-01", valid_to: null, subjects: { id: "maths", name: "Mathematics" } },
        // Only Diya studies Sanskrit.
        { student_id: DIYA, teaching_group_id: "g-sanskrit", valid_from: "2026-04-01", valid_to: null, subjects: { id: "sanskrit", name: "Sanskrit" } },
      ],
    },
    "assessments.select": {
      data: [
        { id: "t1", name: "Periodic test 1", conducted_on: "2026-07-14", max_marks: 20, teaching_group_id: "g-maths-6b" },
        { id: "t2", name: "Sanskrit test", conducted_on: "2026-07-20", max_marks: 50, teaching_group_id: "g-sanskrit" },
      ],
    },
    "marks.select": {
      data: [
        { student_id: AARAV, assessment_id: "t1", status: "present", obtained_marks: 17 },
        { student_id: DIYA, assessment_id: "t1", status: "present", obtained_marks: 12 },
        { student_id: DIYA, assessment_id: "t2", status: "present", obtained_marks: 40 },
      ],
    },
    // Aarav was admitted on 1 April 2019, from the school's old list: the date of admission his card prints, with no Class (#1873); Diya's admission is not read here.
    "student_admissions.select": { data: [{ student_id: AARAV, admitted_on: "2019-04-01", class_level_id: "cl-1", left_on: null, leaving_reason: null, entered_in_error_at: null }] },
    "class_levels.select": { data: [{ id: "cl-1", short_name: "1" }] },
    "remarks.select": {
      data: [
        { student_id: AARAV, subject_id: null, body: "Aarav asks good questions.", written_at: "2026-09-20T10:00:00+00:00" },
        { student_id: DIYA, subject_id: "maths", body: "Diya works carefully.", written_at: "2026-09-01T10:00:00+00:00" },
      ],
    },
    ...overrides,
  };
}

const read = (db: ReturnType<typeof createMockSupabase>) =>
  readSectionCards(db as unknown as Db, SCHOOL, { sectionId: SECTION, termId: TERM, today: "2026-11-03" });

describe("readSectionCards", () => {
  it("gives every child placed in the Section today a card, by roll number, and none to a child with no place during the term", async () => {
    const cards = await read(createMockSupabase({ responses: responses() }));
    expect(cards?.term).toEqual({ id: TERM, name: "Term 1" });
    expect(cards?.section).toEqual({ id: SECTION, label: "6-B", standardLevel: 6 });
    expect(cards?.children.map((c) => [c.name, c.rollNo, c.records !== null])).toEqual([
      ["Diya Kapoor", "2", true],
      ["Aarav Sharma", "4", true],
      ["Zoya Khan", null, false],
    ]);
  });

  it("prints every card on the grades of the Section's stage: Class 6's Middle stage, as the school set them (#512)", async () => {
    // Aarav has 17 / 20 (85%) in Mathematics, Diya 12 / 20 (60%) and 40 / 50 (80%) in Sanskrit.
    const middle = [
      { grade: "Very good", from: 80 },
      { grade: "Good", from: 60 },
      { grade: "Keep going", from: 0 },
    ];
    const db = createMockSupabase({ responses: responses({ "document_settings.select": { data: { grade_bands: { middle, preparatory: [{ grade: "X", from: 50 }, { grade: "Y", from: 0 }] } } } }) });
    const cards = await read(db);
    const [diya, aarav] = cards!.children;
    expect(aarav!.records!.lists.subjects.map((s) => s["subjects.grade"])).toEqual(["Very good"]);
    expect(diya!.records!.lists.subjects.map((s) => [s["subjects.name"], s["subjects.grade"]])).toEqual([
      ["Mathematics", "Good"],
      ["Sanskrit", "Very good"],
    ]);
    // A school that changed none prints CBSE's.
    const cbse = await read(createMockSupabase({ responses: responses() }));
    expect(cbse!.children[1]!.records!.lists.subjects.map((s) => s["subjects.grade"])).toEqual(["A2"]);
  });

  it("keeps each child's records apart though the Section's are read together", async () => {
    const cards = await read(createMockSupabase({ responses: responses() }));
    const [diya, aarav] = cards!.children;
    expect(aarav!.records!.values).toMatchObject({
      "child.name": "Aarav Sharma",
      "child.class_section": "6-B",
      "child.roll_no": "4",
      "child.date_of_birth": "12 March 2014",
      "child.father": "Rohit Sharma",
      "child.joined": "1 April 2019",
      "child.joined_class": null,
      "card.class_teacher": "Meena Iyer",
      "card.principal": "Anita Rao",
      "card.session": "2026-27",
      "attendance.school_days": "2",
      "attendance.present": "1",
      "words.class_teacher": "Aarav asks good questions.",
    });
    // Aarav studies no Sanskrit, so its test is not on his card.
    expect(aarav!.records!.lists.subjects.map((s) => [s["subjects.name"], s["subjects.marks"]])).toEqual([["Mathematics", "17 / 20"]]);
    expect(aarav!.records!.lists.assessments).toHaveLength(1);
    expect(diya!.records!.values).toMatchObject({ "child.date_of_birth": null, "child.guardians": "Sunita Kapoor", "attendance.school_days": "1", "words.class_teacher": null });
    // No admission of Diya's could be read, so no date of admission: never her first place's day (#1873).
    expect(diya!.records!.values).toMatchObject({ "child.joined": null, "child.joined_class": null });
    expect(diya!.records!.lists.subjects.map((s) => [s["subjects.name"], s["subjects.marks"], s["subjects.remark"]])).toEqual([
      ["Mathematics", "12 / 20", "Diya works carefully."],
      ["Sanskrit", "40 / 50", null],
    ]);
  });

  it("prints the day and the reason of leaving on the card of Diya, who left on 20 September 2026, as her own card does, and none on Aarav's (#749)", async () => {
    const admissions = [
      { student_id: DIYA, admitted_on: "2019-04-01", left_on: "2026-09-20", leaving_reason: "Family moving to Pune", entered_in_error_at: null },
      { student_id: AARAV, admitted_on: "2019-04-01", left_on: null, leaving_reason: null, entered_in_error_at: null },
    ];
    const db = createMockSupabase({ responses: responses({ "student_admissions.select": { data: admissions } }) });
    const [diya, aarav] = (await read(db))!.children;
    expect(diya!.records!.values).toMatchObject({ "child.left_on": "20 September 2026", "child.leaving_reason": "Family moving to Pune" });
    expect(aarav!.records!.values).toMatchObject({ "child.left_on": null, "child.leaving_reason": null });
    expect(db.callsFor("student_admissions").find((c) => c.method === "in")?.args[0]).toBe("student_id");
  });

  it("prints each child's first real admission as the date of admission, with its Class only when Rahat recorded it: Diya, admitted in Rahat on 12 August 2026 into Class 6, and Aarav, on the old list since 2 April 2018 and admitted again (#1873)", async () => {
    const admissions = [
      { student_id: DIYA, admitted_on: "2026-08-12", class_level_id: "cl-6", left_on: null, leaving_reason: null, entered_in_error_at: null },
      { student_id: AARAV, admitted_on: "2024-04-05", class_level_id: "cl-6", left_on: null, leaving_reason: null, entered_in_error_at: null },
      { student_id: AARAV, admitted_on: "2018-04-02", class_level_id: "cl-3", left_on: "2021-03-31", leaving_reason: "Family moved to Jaipur", entered_in_error_at: null },
      // An admission entered in error is never the first.
      { student_id: AARAV, admitted_on: "2017-06-01", class_level_id: "cl-1", left_on: null, leaving_reason: null, entered_in_error_at: "2017-06-02T10:00:00+05:30" },
    ];
    const classLevels = [{ id: "cl-6", short_name: "6" }];
    const db = createMockSupabase({ responses: responses({ "student_admissions.select": { data: admissions }, "class_levels.select": { data: classLevels } }) });
    const [diya, aarav] = (await read(db))!.children;
    expect(diya!.records!.values).toMatchObject({ "child.joined": "12 August 2026", "child.joined_class": "6" });
    expect(aarav!.records!.values).toMatchObject({ "child.joined": "2 April 2018", "child.joined_class": null });
    // A Section's cards carry none of a certificate draft's notes for the office, his or hers.
    for (const child of [aarav, diya]) expect([child!.records!.whyEmpty, child!.records!.checkBeside]).toEqual([undefined, undefined]);
    // The school's name and when it came to Rahat, then only the school's own Classes of first admissions made in Rahat.
    expect(db.callsFor("schools").find((c) => c.method === "select")?.args[0]).toBe("name, created_at");
    const asked = db.callsFor("class_levels");
    expect(asked.some((c) => c.method === "eq" && c.args[0] === "school_id" && c.args[1] === SCHOOL)).toBe(true);
    expect(asked.find((c) => c.method === "in")?.args).toEqual(["id", ["cl-6"]]);
  });

  it("fills each child's Learning areas from that child's own shared progress card for the term, and none for a child with no shared card (audit F-162)", async () => {
    const db = createMockSupabase({
      responses: responses({
        "progress_cards.select": { data: [{ student_id: AARAV, areas: { cognitive: { level: "beginner" } } }] },
      }),
    });
    const [diya, aarav] = (await read(db))!.children;
    expect(aarav!.records!.lists.areas).toEqual([{ "areas.name": "Cognitive development", "areas.level": "Beginner (Stream)" }]);
    expect(diya!.records!.lists.areas).toEqual([]);
    const calls = db.callsFor("progress_cards");
    expect(has(calls, "eq", "term_id", TERM)).toBe(true);
    expect(calls.some((c) => c.method === "in" && c.args[0] === "student_id")).toBe(true);
    expect(calls.some((c) => c.method === "not" && c.args[0] === "shared_at" && c.args[1] === "is" && c.args[2] === null)).toBe(true);
  });

  it("asks for the children in pieces and pages, and for the term's own days, tests and remarks", async () => {
    const db = createMockSupabase({ responses: responses() });
    await read(db);
    for (const table of ["student_guardians", "attendance", "subject_enrollments", "marks", "remarks"]) {
      const calls = db.callsFor(table);
      expect(calls.some((c) => c.method === "in" && c.args[0] === "student_id"), table).toBe(true);
      expect(calls.some((c) => c.method === "range" && c.args[0] === 0 && c.args[1] === 999), table).toBe(true);
    }
    expect(db.callsFor("attendance").filter((c) => c.method === "lte").map((c) => c.args)).toEqual([["day", "2026-09-30"]]);
    expect(db.callsFor("assessments").some((c) => c.method === "not" && c.args[0] === "published_at")).toBe(true);
    expect(db.callsFor("rpc.child_record")).toHaveLength(3);
  });

  it("reads page after page while a page comes back full", async () => {
    const full = Array.from({ length: 1000 }, (_, i) => ({ student_id: AARAV, day: `2026-07-${String((i % 28) + 1).padStart(2, "0")}`, status: "present" }));
    let pages = 0;
    const db = createMockSupabase({
      responses: responses({
        "attendance.select": () => {
          pages += 1;
          return { data: pages === 1 ? full : [{ student_id: AARAV, day: "2026-08-01", status: "absent" }] };
        },
      }),
    });
    const cards = await read(db);
    expect(pages).toBe(2);
    expect(cards!.children[1]!.records!.values["attendance.school_days"]).toBe("29");
  });

  it("knows nothing of a term or Section that is not this school's, and gives an empty Section no cards", async () => {
    expect(await read(createMockSupabase({ responses: responses({ "session_terms.select": { data: null } }) }))).toBeNull();
    const empty = await read(
      createMockSupabase({ responses: responses({ "enrollments.select": { data: [] } }) }),
    );
    expect(empty?.children).toEqual([]);
  });

  it("throws when a read fails, so an error is never shown as an empty card", async () => {
    await expect(read(createMockSupabase({ responses: responses({ "marks.select": { error: { message: "boom" } } }) }))).rejects.toThrow();
  });

  it("throws when the Class Diya joined in Rahat cannot be read, so her card never prints a blank line for a Class Rahat has (#1873)", async () => {
    const admissions = [{ student_id: DIYA, admitted_on: "2026-08-12", class_level_id: "cl-6", left_on: null, leaving_reason: null, entered_in_error_at: null }];
    const failed = { data: null, error: { code: "42501", message: "permission denied" } };
    await expect(read(createMockSupabase({ responses: responses({ "student_admissions.select": { data: admissions }, "class_levels.select": failed }) }))).rejects.toThrow();
  });
});
