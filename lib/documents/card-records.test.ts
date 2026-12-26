import { describe, expect, it } from "vitest";
import { createMockSupabase, type CallRecord, type MockResponses } from "@/lib/test-utils/supabase-mock";
import { readCardRecords, readCardTerms, readChildRecords, readSchoolRecords } from "./card-records";
import { FILL_WORDS } from "./fill";

/**
 * One child's records for a term, as a report card prints them (pull request
 * 9, part 2), with the database mocked: what each read asks for, and how the
 * answers become the card's records. The term's place is the one held during
 * it; attendance counts the days marked until the term's end (or today); a
 * subject's tests are added up out of their total with the grade of the
 * card's stage (the school's own, else CBSE's), an absence counted as nothing; the newest remark of the term is the one
 * printed; the confirmed parents come first, else the admission's names. Who
 * may read which records (the admin, every child; published marks only) is
 * the database's own rule, proven in the RLS suite.
 */

type Db = Parameters<typeof readCardRecords>[0];

const SCHOOL = "aaaaaaaa-0000-4000-8000-000000000001";
// NextGen came to Rahat at 10 AM on 15 July 2026, India's time: an admission from before that day came from its old list,
// so its Class joined is never printed and its day carries a note on the draft (#1873).
const IN_RAHAT_SINCE = "2026-07-15T04:30:00+00:00";
const TERM = "11111111-0000-4000-8000-000000000001";
const CHILD = "22222222-0000-4000-8000-000000000001";
const MATHS = "33333333-0000-4000-8000-000000000001";
const ENGLISH = "33333333-0000-4000-8000-000000000002";
const HINDI = "33333333-0000-4000-8000-000000000003";

const TERM_ROW = { id: TERM, name: "Term 1", starts_on: "2026-04-01", ends_on: "2026-09-30", session_id: "sess-1" };

function responses(overrides: MockResponses = {}): MockResponses {
  return {
    "session_terms.select": { data: TERM_ROW },
    "academic_sessions.select": { data: { name: "2026-27" } },
    "students.select": { data: { full_name: "Aarav Sharma", admission_no: "NG-2019-0142" } },
    // The date of birth and the admission's parents come only through child_record (#64, #513).
    "rpc.child_record": {
      data: [
        {
          student_id: CHILD,
          sees_details: true,
          date_of_birth: "2014-03-12",
          sees_family: true,
          father_name: "Rohit Sharma",
          mother_name: "Meera Sharma",
        },
      ],
    },
    "schools.select": { data: { name: "NextGen Public School", created_at: IN_RAHAT_SINCE } },
    // Aarav is at the school: his one admission is open (#749), his date of admission (#1873), from the school's old list.
    "student_admissions.select": { data: [{ admitted_on: "2019-04-01", class_level_id: "cl-1", left_on: null, leaving_reason: null, entered_in_error_at: null }] },
    "class_levels.select": { data: { short_name: "1" } },
    // The session's places: one in the next term only, and the place held during Term 1. The date of admission no longer comes from a place (#1873).
    "enrollments.select": {
      data: [
        { section_id: "sec-7b", roll_no: 9, valid_from: "2026-10-01", valid_to: null },
        { section_id: "sec-6b", roll_no: 4, valid_from: "2026-04-01", valid_to: "2026-09-30" },
      ],
    },
    "sections.select": { data: { name: "B", class_levels: { name: "Class 6", short_name: "6" } } },
    "responsibility_assignments.select": { data: [{ valid_from: "2026-04-01", staff: { full_name: "Ritu Sharma" } }] },
    "staff.select": { data: [{ full_name: "Anita Rao" }] },
    "student_guardians.select": {
      data: [
        { relation: "father", is_primary_contact: false, guardians: { full_name: "Rohit Sharma" } },
        { relation: "mother", is_primary_contact: true, guardians: { full_name: "Meera Sharma" } },
      ],
    },
    "attendance.select": {
      data: [
        { day: "2026-07-01", status: "present" },
        // Two periods on one day: the day counts once, as present.
        { day: "2026-07-02", status: "absent" },
        { day: "2026-07-02", status: "present" },
        { day: "2026-07-03", status: "medical_leave" },
        { day: "2026-07-06", status: "absent" },
      ],
    },
    "subject_enrollments.select": {
      data: [
        { teaching_group_id: "g-maths", valid_from: "2026-04-01", valid_to: null, subjects: { id: MATHS, name: "Mathematics" } },
        { teaching_group_id: "g-english", valid_from: "2026-04-01", valid_to: null, subjects: { id: ENGLISH, name: "English" } },
        { teaching_group_id: "g-hindi", valid_from: "2026-04-01", valid_to: null, subjects: { id: HINDI, name: "Hindi" } },
        // A subject begun after the term: not on this term's card.
        { teaching_group_id: "g-art", valid_from: "2026-10-05", valid_to: null, subjects: { id: "art", name: "Art" } },
      ],
    },
    "remarks.select": {
      data: [
        { subject_id: MATHS, body: "Earlier remark.", written_at: "2026-07-10T10:00:00+00:00" },
        { subject_id: MATHS, body: "Strong in fractions.", written_at: "2026-09-01T10:00:00+00:00" },
        { subject_id: null, body: "Aarav asks good questions.", written_at: "2026-09-20T10:00:00+00:00" },
      ],
    },
    "assessments.select": {
      data: [
        { id: "t1", name: "Periodic test 1", conducted_on: "2026-07-14", max_marks: 20, teaching_group_id: "g-maths" },
        { id: "t2", name: "Periodic test 2", conducted_on: "2026-08-14", max_marks: "20", teaching_group_id: "g-maths" },
        { id: "t3", name: "Half-yearly", conducted_on: "2026-09-20", max_marks: 80, teaching_group_id: "g-maths" },
        { id: "t4", name: "Reading test", conducted_on: "2026-07-20", max_marks: 50, teaching_group_id: "g-english" },
        { id: "t5", name: "Writing test", conducted_on: "2026-08-20", max_marks: 50, teaching_group_id: "g-english" },
      ],
    },
    "marks.select": {
      data: [
        { assessment_id: "t1", status: "present", obtained_marks: 17 },
        { assessment_id: "t2", status: "present", obtained_marks: "15" },
        { assessment_id: "t3", status: "present", obtained_marks: 66 },
        { assessment_id: "t4", status: "absent", obtained_marks: null },
        { assessment_id: "t5", status: "present", obtained_marks: 40 },
      ],
    },
    ...overrides,
  };
}

const read = (db: ReturnType<typeof createMockSupabase>, today = "2026-11-03") =>
  readCardRecords(db as unknown as Db, SCHOOL, { studentId: CHILD, termId: TERM, today });

const filters = (calls: CallRecord[]) => calls.map((c) => [c.method, ...c.args]);

describe("readCardRecords", () => {
  it("reads the card, the child and the place held during the term", async () => {
    const db = createMockSupabase({ responses: responses() });
    const records = (await read(db))!;
    expect(records.values).toMatchObject({
      "card.report": "Term 1",
      "card.session": "2026-27",
      "card.period": "Term 1",
      "card.class_teacher": "Ritu Sharma",
      "card.principal": "Anita Rao",
      "child.name": "Aarav Sharma",
      "child.admission_no": "NG-2019-0142",
      "child.class_section": "6-B",
      "child.roll_no": "4",
      "child.date_of_birth": "12 March 2014",
      // The main contact first.
      "child.guardians": "Meera Sharma, Rohit Sharma",
      // For a certificate or a letter: each parent, the Class alone, the day the child joined, today, the school.
      "child.father": "Rohit Sharma",
      "child.mother": "Meera Sharma",
      "child.class": "6",
      // His first real admission (#1873); it is older than the school's first day in Rahat, so no Class.
      "child.joined": "1 April 2019",
      "child.joined_class": null,
      // Still at the school, so no day or reason of leaving (#749).
      "child.left_on": null,
      "child.leaving_reason": null,
      "card.today": "3 November 2026",
      "card.school": "NextGen Public School",
      "words.class_teacher": "Aarav asks good questions.",
      "words.child": null,
      "words.parent": null,
      "words.result": null,
    });
    // On the draft, why the Class is empty and a note to check the day; the issued certificate drops both (issue.ts).
    expect(records.whyEmpty).toEqual({ "child.joined_class": FILL_WORDS.beforeRahat });
    expect(records.checkBeside).toEqual({ "child.joined": FILL_WORDS.fromOldList });
    // The school's name, and when it came to Rahat.
    expect(db.callsFor("schools").find((c) => c.method === "select")?.args[0]).toBe("name, created_at");
    // The child's row gives the name and number only; the private columns are child_record's.
    expect(db.callsFor("students").find((c) => c.method === "select")?.args[0]).toBe("full_name, admission_no");
    expect(db.callsFor("rpc.child_record").map((c) => c.args[0])).toEqual([{ p_student: CHILD }]);
    // The Section and its Class teacher are the term's, not the next term's.
    expect(filters(db.callsFor("sections"))).toContainEqual(["eq", "id", "sec-6b"]);
    expect(filters(db.callsFor("responsibility_assignments"))).toEqual(
      expect.arrayContaining([
        ["eq", "section_id", "sec-6b"],
        ["lte", "valid_from", "2026-09-30"],
        ["or", "valid_to.is.null,valid_to.gte.2026-04-01"],
      ]),
    );
  });

  it("counts the term's days one answer a day, until the term's end or today", async () => {
    const db = createMockSupabase({ responses: responses() });
    const records = (await read(db))!;
    expect(records.values).toMatchObject({
      "attendance.school_days": "4",
      "attendance.present": "2",
      "attendance.leave": "1",
      "attendance.absent": "1",
      // One decimal since Harsh's decision of 8 December 2026 (#1237), as the term's attendance page shows it; it was "50%".
      "attendance.percent": "50.0%",
    });
    expect(filters(db.callsFor("attendance"))).toEqual(expect.arrayContaining([["gte", "day", "2026-04-01"], ["lte", "day", "2026-09-30"]]));
    // Looked at mid-term, the days so far.
    const mid = createMockSupabase({ responses: responses() });
    await read(mid, "2026-07-15");
    expect(filters(mid.callsFor("attendance"))).toContainEqual(["lte", "day", "2026-07-15"]);
    // No day marked: nothing to say yet.
    const none = (await read(createMockSupabase({ responses: responses({ "attendance.select": { data: [] } }) })))!;
    expect(none.values["attendance.school_days"]).toBeNull();
    expect(none.values["attendance.percent"]).toBeNull();
  });

  it("Aarav's Term I report card, present on 2 of the 3 days marked, says 66.6% as 6-B's Attendance this term does, never 67%", async () => {
    const db = createMockSupabase({
      responses: responses({
        "attendance.select": {
          data: [
            { day: "2026-07-01", status: "present" },
            { day: "2026-07-02", status: "present" },
            { day: "2026-07-03", status: "absent" },
          ],
        },
      }),
    });
    expect((await read(db))!.values["attendance.percent"]).toBe("66.6%");
  });

  it("adds each subject's published tests up with its grade, and lists every test", async () => {
    const db = createMockSupabase({ responses: responses() });
    const records = (await read(db))!;
    expect(records.lists.subjects).toEqual([
      { "subjects.name": "English", "subjects.marks": "40 / 100 (absent in 1 test)", "subjects.grade": "D", "subjects.remark": null },
      { "subjects.name": "Hindi", "subjects.marks": null, "subjects.grade": null, "subjects.remark": null },
      { "subjects.name": "Mathematics", "subjects.marks": "98 / 120", "subjects.grade": "A2", "subjects.remark": "Strong in fractions." },
    ]);
    expect(records.lists.assessments.map((a) => [a["assessments.subject"], a["assessments.name"], a["assessments.date"], a["assessments.marks"]])).toEqual([
      ["Mathematics", "Periodic test 1", "14 July 2026", "17 / 20"],
      ["English", "Reading test", "20 July 2026", "Absent"],
      ["Mathematics", "Periodic test 2", "14 August 2026", "15 / 20"],
      ["English", "Writing test", "20 August 2026", "40 / 50"],
      ["Mathematics", "Half-yearly", "20 September 2026", "66 / 80"],
    ]);
    expect(records.lists.areas).toEqual([]);
    // Only the term's published, kept tests, in the groups that teach the child: those put in
    // the term, and those saved with no term whose date falls in it (the owner, 3 November 2026).
    const asked = filters(db.callsFor("assessments"));
    expect(asked).toEqual(
      expect.arrayContaining([
        ["or", `term_id.eq.${TERM},and(term_id.is.null,conducted_on.gte.2026-04-01,conducted_on.lte.2026-09-30)`],
        ["not", "published_at", "is", null],
        ["is", "archived_at", null],
        ["in", "teaching_group_id", ["g-maths", "g-english", "g-hindi"]],
      ]),
    );
  });

  it("fills Learning areas from Aarav's UKG progress card for the term once Mrs Das has shared it, each level as Beginner (Stream), so her preview and the card the principal issues match (audit F-162)", async () => {
    const db = createMockSupabase({
      responses: responses({
        "progress_cards.select": {
          data: { areas: { language: { level: "progressing", remark: "Tells a story in order." }, physical: { level: "proficient" } } },
        },
      }),
    });
    const records = (await read(db))!;
    expect(records.lists.areas).toEqual([
      { "areas.name": "Physical development", "areas.level": "Proficient (Sky)" },
      { "areas.name": "Language and literacy", "areas.level": "Progressing (Mountain)" },
    ]);
    expect(filters(db.callsFor("progress_cards"))).toEqual(
      expect.arrayContaining([
        ["eq", "school_id", SCHOOL],
        ["eq", "student_id", CHILD],
        ["eq", "term_id", TERM],
        ["not", "shared_at", "is", null],
      ]),
    );
  });

  it("prints the grades of the card's stage: the school's own for Class 6's Middle stage, the stage asked for, CBSE's for a Class off the list (#512)", async () => {
    // Middle stage at this school: A from 75, B from 50, C below. Mathematics is 98 / 120 (82%), English 40 / 100.
    const middle = [
      { grade: "A", from: 75 },
      { grade: "B", from: 50 },
      { grade: "C", from: 0 },
    ];
    const school = (level: number | null) =>
      createMockSupabase({
        responses: responses({
          "sections.select": { data: { name: "B", class_levels: { name: "Class 6", short_name: "6", standard_level: level } } },
          "document_settings.select": { data: { grade_bands: { middle } } },
        }),
      });
    const grades = (records: Awaited<ReturnType<typeof readCardRecords>>) => records!.lists.subjects.map((s) => [s["subjects.name"], s["subjects.grade"]]);
    const db = school(6);
    expect(grades(await read(db))).toEqual([
      ["English", "C"],
      ["Hindi", null],
      ["Mathematics", "A"],
    ]);
    expect(db.callsFor("document_settings").some((c) => c.method === "eq" && c.args[0] === "school_id" && c.args[1] === SCHOOL)).toBe(true);
    // The Secondary stage's card, asked for by its page, prints the Secondary stage's grades: CBSE's here.
    expect(grades(await readCardRecords(school(6) as unknown as Db, SCHOOL, { studentId: CHILD, termId: TERM, today: "2026-11-03", stage: "secondary" }))).toEqual([
      ["English", "D"],
      ["Hindi", null],
      ["Mathematics", "A2"],
    ]);
    expect(grades(await read(school(null)))).toEqual([
      ["English", "D"],
      ["Hindi", null],
      ["Mathematics", "A2"],
    ]);
  });

  it("names the parents from the admission when the school has confirmed none", async () => {
    const records = (await read(createMockSupabase({ responses: responses({ "student_guardians.select": { data: [] } }) })))!;
    expect(records.values["child.guardians"]).toBe("Rohit Sharma, Meera Sharma");
  });

  it("names each parent from the admission, else the confirmed parent of that relation", async () => {
    const noAdmission = { student_id: CHILD, sees_details: true, date_of_birth: null, sees_family: true, father_name: null, mother_name: " " };
    const records = (await read(createMockSupabase({ responses: responses({ "rpc.child_record": { data: [noAdmission] } }) })))!;
    expect(records.values["child.father"]).toBe("Rohit Sharma");
    expect(records.values["child.mother"]).toBe("Meera Sharma");
    const none = (await read(
      createMockSupabase({ responses: responses({ "rpc.child_record": { data: [noAdmission] }, "student_guardians.select": { data: [] } }) }),
    ))!;
    expect(none.values["child.father"]).toBeNull();
    expect(none.values["child.mother"]).toBeNull();
  });

  it("leaves the date of birth and the admission's parents empty when the rule shows them to no one", async () => {
    const hidden = { student_id: CHILD, sees_details: false, date_of_birth: null, sees_family: false, father_name: null, mother_name: null };
    const records = (await read(
      createMockSupabase({ responses: responses({ "rpc.child_record": { data: [hidden] }, "student_guardians.select": { data: [] } }) }),
    ))!;
    expect(records.values["child.date_of_birth"]).toBeNull();
    expect(records.values["child.guardians"]).toBeNull();
    expect(records.values["child.name"]).toBe("Aarav Sharma");
  });

  it("gives nothing for a term that isn't the school's, or a child with no place during it", async () => {
    expect(await read(createMockSupabase({ responses: responses({ "session_terms.select": { data: null } }) }))).toBeNull();
    expect(
      await read(
        createMockSupabase({ responses: responses({ "enrollments.select": { data: [{ section_id: "sec-7b", roll_no: 9, valid_from: "2026-10-01", valid_to: null }] } }) }),
      ),
    ).toBeNull();
  });

  it("throws on a failed read rather than fill an empty card", async () => {
    await expect(read(createMockSupabase({ responses: responses({ "marks.select": { error: { message: "boom" } } }) }))).rejects.toThrow();
    await expect(read(createMockSupabase({ responses: responses({ "rpc.child_record": { error: { message: "boom" } } }) }))).rejects.toThrow();
    // A refused read of the child's admissions is an error, never an empty "Left the school" (#749).
    await expect(
      read(createMockSupabase({ responses: responses({ "student_admissions.select": { data: null, error: { code: "42501", message: "permission denied" } } }) })),
    ).rejects.toThrow();
  });
});

describe("readCardTerms", () => {
  const TERMS = [
    { id: "term-1", name: "Term 1", starts_on: "2026-04-01", ends_on: "2026-09-30" },
    { id: "term-2", name: "Term 2", starts_on: "2026-10-01", ends_on: "2027-01-04" },
    { id: "term-3", name: "Term 3", starts_on: "2027-01-05", ends_on: "2027-03-31" },
  ];
  /** The term a count asks about, from its filter: the tests put in it, or dated in it with none. */
  const termAsked = (chain: CallRecord[]) => /^term_id\.eq\.([^,]+),/.exec(String(chain.find((c) => c.method === "or")?.args[0]))?.[1];
  const terms = (published: Record<string, number>) =>
    createMockSupabase({
      responses: {
        "schools.select": { data: { current_session_id: "sess-1" } },
        "session_terms.select": { data: TERMS },
        "assessments.select": (chain) => ({ count: published[String(termAsked(chain))] ?? 0 }),
      },
    }) as unknown as Db;

  it("starts at the latest term begun that has published marks, and says which terms have them", async () => {
    const got = await readCardTerms(terms({ "term-1": 12, "term-2": 0 }), SCHOOL, "2026-11-03");
    expect(got).toEqual({
      terms: [
        { id: "term-1", name: "Term 1", marks: true },
        { id: "term-2", name: "Term 2", marks: false },
        { id: "term-3", name: "Term 3", marks: false },
      ],
      first: "term-1",
    });
    expect((await readCardTerms(terms({ "term-1": 12, "term-2": 3 }), SCHOOL, "2026-11-03")).first).toBe("term-2");
  });

  it("counts a test saved with no term in the term its date falls in", async () => {
    const db = createMockSupabase({
      responses: {
        "schools.select": { data: { current_session_id: "sess-1" } },
        "session_terms.select": { data: TERMS },
        "assessments.select": { count: 0 },
      },
    });
    await readCardTerms(db as unknown as Db, SCHOOL, "2026-11-03");
    expect(filters(db.callsFor("assessments")).filter((f) => f[0] === "or")).toEqual([
      ["or", "term_id.eq.term-1,and(term_id.is.null,conducted_on.gte.2026-04-01,conducted_on.lte.2026-09-30)"],
      ["or", "term_id.eq.term-2,and(term_id.is.null,conducted_on.gte.2026-10-01,conducted_on.lte.2027-01-04)"],
    ]);
  });

  it("offers a child who has left the terms of their last session, once the school has moved to the next", async () => {
    // Zoya left on 31 March 2027; in May her family asks for a character certificate, and the school is in 2027-28.
    const db = createMockSupabase({
      responses: { "schools.select": { data: { current_session_id: "sess-2" } }, "enrollments.select": { data: [{ session_id: "sess-1", valid_from: "2026-04-01", valid_to: "2027-03-31" }, { session_id: "sess-0", valid_from: "2025-04-01", valid_to: "2026-03-31" }] }, "session_terms.select": { data: TERMS }, "assessments.select": { count: 1 } },
    });
    expect((await readCardTerms(db as unknown as Db, SCHOOL, "2027-05-10", "zoya")).first).toBe("term-3");
    expect(filters(db.callsFor("enrollments"))).toEqual(expect.arrayContaining([["eq", "student_id", "zoya"], ["lte", "valid_from", "2027-05-10"], ["order", "valid_from", { ascending: false }]]));
    expect(filters(db.callsFor("session_terms"))).toContainEqual(["eq", "session_id", "sess-1"]);
  });

  // Part 60's review of #1822: Term 2 was offered first, and Make certificate then found no place for her in it.
  it("offers Zoya, who left on 20 September in Term 1, that term alone in November, when Term 2 has begun and has marks", async () => {
    const db = createMockSupabase({
      responses: {
        "schools.select": { data: { current_session_id: "sess-1" } },
        "enrollments.select": { data: [{ session_id: "sess-1", valid_from: "2026-04-01", valid_to: "2026-09-20" }] },
        "session_terms.select": { data: TERMS },
        "assessments.select": { count: 1 },
      },
    });
    expect(await readCardTerms(db as unknown as Db, SCHOOL, "2026-11-15", "zoya")).toEqual({ terms: [{ id: "term-1", name: "Term 1", marks: true }], first: "term-1" });
  });

  it("offers Zoya, who joined on 15 November in Term 2 and left in February, Terms 2 and 3 and not the one before she joined", async () => {
    const db = createMockSupabase({
      responses: {
        "schools.select": { data: { current_session_id: "sess-1" } },
        "enrollments.select": { data: [{ session_id: "sess-1", valid_from: "2026-11-15", valid_to: "2027-02-12" }] },
        "session_terms.select": { data: TERMS },
        "assessments.select": { count: 0 },
      },
    });
    const got = await readCardTerms(db as unknown as Db, SCHOOL, "2027-03-01", "zoya");
    expect(got.terms.map((t) => t.name)).toEqual(["Term 2", "Term 3"]);
    expect(got.first).toBe("term-3");
  });

  it("falls back to the latest term begun, then the first, and gives none without a current session", async () => {
    expect((await readCardTerms(terms({}), SCHOOL, "2026-11-03")).first).toBe("term-2");
    expect((await readCardTerms(terms({}), SCHOOL, "2026-03-01")).first).toBe("term-1");
    const none = createMockSupabase({ responses: { "schools.select": { data: { current_session_id: null } } } }) as unknown as Db;
    expect(await readCardTerms(none, SCHOOL, "2026-11-03")).toEqual({ terms: [], first: null });
  });
});

describe("the school's own records, for a page that names no child", () => {
  it("reads the school's name, the current session, the principal and today, and nothing about a child", async () => {
    const db = createMockSupabase({
      responses: {
        "schools.select": { data: { name: "NextGen Public School", current_session_id: "sess-1" } },
        "academic_sessions.select": { data: { name: "2026-27" } },
        "staff.select": { data: [{ full_name: "Anita Rao" }] },
      },
    });
    expect(await readSchoolRecords(db as unknown as Db, SCHOOL, "2026-11-03")).toEqual({
      values: { "card.session": "2026-27", "card.principal": "Anita Rao", "card.today": "3 November 2026", "card.school": "NextGen Public School" },
      lists: { subjects: [], assessments: [], areas: [] },
    });
    const tables = new Set(db.calls.map((c: CallRecord) => c.table));
    expect([...tables].sort()).toEqual(["academic_sessions", "schools", "staff"]);
  });

  it("leaves the session empty when the school has none current", async () => {
    const db = createMockSupabase({
      responses: { "schools.select": { data: { name: "NextGen Public School", current_session_id: null } }, "staff.select": { data: [] } },
    });
    const records = await readSchoolRecords(db as unknown as Db, SCHOOL, "2026-11-03");
    expect(records.values["card.session"]).toBeNull();
    expect(records.values["card.principal"]).toBeNull();
  });
});

describe("one child's records as they stand today, for a document that needs no term", () => {
  // A child who joined in the second term: Term 1 holds no place for them, today's place is what a certificate prints.
  const joinedLate = (overrides: MockResponses = {}) =>
    createMockSupabase({
      responses: {
        "schools.select": { data: { name: "NextGen Public School", created_at: IN_RAHAT_SINCE } },
        "students.select": { data: { full_name: "Aarav Sharma", admission_no: "NG-2026-0311" } },
        "rpc.child_record": { data: [{ student_id: CHILD, sees_details: true, date_of_birth: "2014-03-12", sees_family: true, father_name: "Rohit Sharma", mother_name: null }] },
        "enrollments.select": { data: [{ section_id: "sec-7b", session_id: "sess-1", roll_no: 31, valid_from: "2026-10-01", valid_to: null }] },
        "student_guardians.select": { data: [{ relation: "mother", is_primary_contact: true, guardians: { full_name: "Meera Sharma" } }] },
        "staff.select": { data: [{ full_name: "Anita Rao" }] },
        "sections.select": { data: { name: "B", class_levels: { name: "Class 7", short_name: "7" } } },
        "academic_sessions.select": { data: { name: "2026-27" } },
        "student_admissions.select": { data: [{ admitted_on: "2026-10-01", class_level_id: "cl-7", left_on: null, leaving_reason: null, entered_in_error_at: null }] },
        "class_levels.select": { data: { short_name: "7" } },
        ...overrides,
      },
    });

  it("fills a child who joined mid-session from the place they hold today, with no term read", async () => {
    const db = joinedLate();
    expect(await readChildRecords(db as unknown as Db, SCHOOL, { studentId: CHILD, today: "2026-11-03" })).toEqual({
      values: {
        "card.session": "2026-27",
        "card.principal": "Anita Rao",
        "card.today": "3 November 2026",
        "card.school": "NextGen Public School",
        "child.name": "Aarav Sharma",
        "child.admission_no": "NG-2026-0311",
        "child.class_section": "7-B",
        "child.roll_no": "31",
        "child.date_of_birth": "12 March 2014",
        "child.guardians": "Meera Sharma",
        "child.father": "Rohit Sharma",
        "child.mother": "Meera Sharma",
        "child.class": "7",
        "child.joined": "1 October 2026",
        "child.joined_class": "7",
        "child.left_on": null,
        "child.leaving_reason": null,
      },
      lists: { subjects: [], assessments: [], areas: [] },
    });
    const tables = new Set(db.calls.map((c: CallRecord) => c.table));
    for (const termly of ["session_terms", "attendance", "subject_enrollments", "assessments", "marks", "remarks"]) expect(tables.has(termly), termly).toBe(false);
    expect(filters(db.callsFor("sections"))).toContainEqual(["eq", "id", "sec-7b"]);
  });

  it("uses the place held today over an earlier one, else the latest, with that place's session", async () => {
    const places = [
      { section_id: "sec-6b", session_id: "sess-0", roll_no: 4, valid_from: "2025-04-01", valid_to: "2026-03-31" },
      { section_id: "sec-7b", session_id: "sess-1", roll_no: 9, valid_from: "2026-04-01", valid_to: "2027-03-31" },
    ];
    // The date of admission is the admission's own day (#1873), here the day the earlier place began.
    const today = joinedLate({
      "enrollments.select": { data: places },
      "student_admissions.select": { data: [{ admitted_on: "2025-04-01", class_level_id: "cl-6", left_on: null, leaving_reason: null, entered_in_error_at: null }] },
    });
    const now = await readChildRecords(today as unknown as Db, SCHOOL, { studentId: CHILD, today: "2026-11-03" });
    expect(now?.values["child.roll_no"]).toBe("9");
    expect(now?.values["child.joined"]).toBe("1 April 2025");
    expect(filters(today.callsFor("academic_sessions"))).toContainEqual(["eq", "id", "sess-1"]);
    // A child who has left: their latest place, as a transfer certificate prints it.
    const left = joinedLate({ "enrollments.select": { data: places.slice(0, 1) } });
    const gone = await readChildRecords(left as unknown as Db, SCHOOL, { studentId: CHILD, today: "2026-11-03" });
    expect(gone?.values["child.roll_no"]).toBe("4");
    expect(filters(left.callsFor("academic_sessions"))).toContainEqual(["eq", "id", "sess-0"]);
  });

  it("fills Zoya's transfer certificate with the day and the reason the office recorded when she left, 20 September 2026 (#749)", async () => {
    const zoya = { admitted_on: "2019-04-01", left_on: "2026-09-20", leaving_reason: "Family moving to Pune", entered_in_error_at: null };
    const db = joinedLate({ "student_admissions.select": { data: [zoya] } });
    const records = await readChildRecords(db as unknown as Db, SCHOOL, { studentId: CHILD, today: "2026-09-21" });
    expect(records?.values["child.left_on"]).toBe("20 September 2026");
    expect(records?.values["child.leaving_reason"]).toBe("Family moving to Pune");
    const asked = db.callsFor("student_admissions");
    expect(asked.find((c) => c.method === "select")?.args[0]).toBe("admitted_on, class_level_id, left_on, leaving_reason, entered_in_error_at");
    expect(filters(asked)).toEqual(expect.arrayContaining([["eq", "school_id", SCHOOL], ["eq", "student_id", CHILD]]));
    // On a page that also names a term (a transfer certificate's working days), the term's reader fills them the same way.
    const term = createMockSupabase({ responses: responses({ "student_admissions.select": { data: [zoya] } }) });
    const card = await read(term);
    expect(card?.values["child.left_on"]).toBe("20 September 2026");
    expect(card?.values["child.leaving_reason"]).toBe("Family moving to Pune");
    // Only Zoya's own admissions at this school, never another child's leaving.
    const termAsked = term.callsFor("student_admissions");
    expect(termAsked.find((c) => c.method === "select")?.args[0]).toBe("admitted_on, class_level_id, left_on, leaving_reason, entered_in_error_at");
    expect(filters(termAsked)).toEqual(expect.arrayContaining([["eq", "school_id", SCHOOL], ["eq", "student_id", CHILD]]));
  });

  it("leaves the day and the reason of leaving empty for a leaving entered in error, or for someone who may not read the child's admissions", async () => {
    const mistaken = joinedLate({
      "student_admissions.select": {
        data: [
          { admitted_on: "2019-04-01", left_on: null, leaving_reason: null, entered_in_error_at: null },
          { admitted_on: "2026-09-01", left_on: "2026-09-02", leaving_reason: "Entered in error", entered_in_error_at: "2026-09-02T10:00:00+05:30" },
        ],
      },
    });
    const kept = await readChildRecords(mistaken as unknown as Db, SCHOOL, { studentId: CHILD, today: "2026-11-03" });
    expect([kept?.values["child.left_on"], kept?.values["child.leaving_reason"]]).toEqual([null, null]);
    const unseen = joinedLate({ "student_admissions.select": { data: [] } });
    const blank = await readChildRecords(unseen as unknown as Db, SCHOOL, { studentId: CHILD, today: "2026-11-03" });
    expect([blank?.values["child.left_on"], blank?.values["child.leaving_reason"]]).toEqual([null, null]);
    const broken = joinedLate({ "student_admissions.select": { data: null, error: { code: "42501", message: "permission denied" } } });
    await expect(readChildRecords(broken as unknown as Db, SCHOOL, { studentId: CHILD, today: "2026-11-03" })).rejects.toThrow();
  });

  // A certificate's "Date of admission" is the child's first real admission, with the Class it was into when Rahat knows it
  // (#1873; the coordinator's decision of 26 December 2026, from CBSE's "Date of first admission in the school with Class"):
  // Rahat knows it for an admission made in Rahat, not for one from the school's old list (option A put to the coordinator).
  const CLASS_OF: Record<string, string> = { "cl-1": "1", "cl-3": "3", "cl-6": "6" };
  const classLevels = (chain: CallRecord[]) => {
    const id = chain.find((c) => c.method === "eq" && c.args[0] === "id")?.args[1] as string | undefined;
    return { data: id && CLASS_OF[id] ? { short_name: CLASS_OF[id] } : null };
  };

  it("gives Meera, admitted on 12 August 2026 in the middle of the session and placed in 6-B two days later, 12 August 2026 and Class 6 as her date of admission (#1873)", async () => {
    const db = joinedLate({
      "enrollments.select": { data: [{ section_id: "sec-6b", session_id: "sess-1", roll_no: 41, valid_from: "2026-08-14", valid_to: null }] },
      "student_admissions.select": { data: [{ admitted_on: "2026-08-12", class_level_id: "cl-6", left_on: null, leaving_reason: null, entered_in_error_at: null }] },
      "class_levels.select": classLevels,
    });
    const records = await readChildRecords(db as unknown as Db, SCHOOL, { studentId: CHILD, today: "2026-11-03" });
    expect([records?.values["child.joined"], records?.values["child.joined_class"]]).toEqual(["12 August 2026", "6"]);
    // Rahat saw her admission, so her draft carries no note.
    expect([records?.whyEmpty, records?.checkBeside]).toEqual([undefined, undefined]);
    // The school's own Class, by its id.
    expect(filters(db.callsFor("class_levels"))).toEqual(expect.arrayContaining([["eq", "school_id", SCHOOL], ["eq", "id", "cl-6"]]));
  });

  it("gives Ishaan, on the school's old list since 4 April 2019, that day and no Class, not 1 April 2026 when his first place in Rahat began (#1873)", async () => {
    const db = joinedLate({
      "enrollments.select": { data: [{ section_id: "sec-7b", session_id: "sess-1", roll_no: 12, valid_from: "2026-04-01", valid_to: null }] },
      "student_admissions.select": { data: [{ admitted_on: "2019-04-04", class_level_id: "cl-1", left_on: null, leaving_reason: null, entered_in_error_at: null }] },
      "class_levels.select": classLevels,
    });
    const records = await readChildRecords(db as unknown as Db, SCHOOL, { studentId: CHILD, today: "2026-11-03" });
    expect([records?.values["child.joined"], records?.values["child.joined_class"]]).toEqual(["4 April 2019", null]);
    // The list may have written the Class he is in now, so it is never printed as the Class he joined.
    expect(db.callsFor("class_levels")).toEqual([]);
    // His draft says why the Class is empty, and to check the day against the admission register.
    expect([records?.whyEmpty, records?.checkBeside]).toEqual([{ "child.joined_class": FILL_WORDS.beforeRahat }, { "child.joined": FILL_WORDS.fromOldList }]);
  });

  it("fills the Class joined only for an admission made in Rahat, from 15 July 2026 when NextGen came to Rahat, and leaves it empty with its reason before that (#1873)", async () => {
    const admitted = (admitted_on: string, school: MockResponses = {}) =>
      joinedLate({
        "student_admissions.select": { data: [{ admitted_on, class_level_id: "cl-6", left_on: null, leaving_reason: null, entered_in_error_at: null }] },
        "class_levels.select": classLevels,
        ...school,
      });
    const onTheDay = await readChildRecords(admitted("2026-07-15") as unknown as Db, SCHOOL, { studentId: CHILD, today: "2026-11-03" });
    expect([onTheDay?.values["child.joined"], onTheDay?.values["child.joined_class"]]).toEqual(["15 July 2026", "6"]);
    expect(onTheDay?.whyEmpty).toBeUndefined();
    const before = await readChildRecords(admitted("2026-07-14") as unknown as Db, SCHOOL, { studentId: CHILD, today: "2026-11-03" });
    expect([before?.values["child.joined"], before?.values["child.joined_class"]]).toEqual(["14 July 2026", null]);
    expect([before?.whyEmpty, before?.checkBeside]).toEqual([{ "child.joined_class": FILL_WORDS.beforeRahat }, { "child.joined": FILL_WORDS.fromOldList }]);
    // A day the Rahat team named for a list row with none, 1 April 2026, is older than that day too, so the draft says to check it.
    const standIn = await readChildRecords(admitted("2026-04-01") as unknown as Db, SCHOOL, { studentId: CHILD, today: "2026-11-03" });
    expect([standIn?.values["child.joined"], standIn?.values["child.joined_class"], standIn?.checkBeside]).toEqual(["1 April 2026", null, { "child.joined": FILL_WORDS.fromOldList }]);
    // With no first day known, the Class is never guessed and no note claims where the admission came from.
    const unknown = await readChildRecords(admitted("2026-08-12", { "schools.select": { data: { name: "NextGen Public School", created_at: null } } }) as unknown as Db, SCHOOL, { studentId: CHILD, today: "2026-11-03" });
    expect([unknown?.values["child.joined"], unknown?.values["child.joined_class"], unknown?.whyEmpty, unknown?.checkBeside]).toEqual(["12 August 2026", null, undefined, undefined]);
  });

  it("gives Zoya, admitted on 2 April 2018 and admitted again on 5 April 2024, both before Rahat, her first admission: 2 April 2018, and no Class (#1873)", async () => {
    const db = joinedLate({
      "enrollments.select": { data: [{ section_id: "sec-7b", session_id: "sess-1", roll_no: 7, valid_from: "2026-04-01", valid_to: null }] },
      "student_admissions.select": {
        data: [
          { admitted_on: "2024-04-05", class_level_id: "cl-6", left_on: null, leaving_reason: null, entered_in_error_at: null },
          { admitted_on: "2018-04-02", class_level_id: "cl-3", left_on: "2021-03-31", leaving_reason: "Family moved to Jaipur", entered_in_error_at: null },
        ],
      },
      "class_levels.select": classLevels,
    });
    const records = await readChildRecords(db as unknown as Db, SCHOOL, { studentId: CHILD, today: "2026-11-03" });
    expect([records?.values["child.joined"], records?.values["child.joined_class"]]).toEqual(["2 April 2018", null]);
    // She is at the school again, so her earlier leaving is not on the certificate.
    expect(records?.values["child.left_on"]).toBeNull();
  });

  it("leaves the date of admission empty for someone who may not read the child's admissions, and the Class empty when the admission names none, never a guess (#1873)", async () => {
    const unseen = joinedLate({ "student_admissions.select": { data: [] } });
    const blank = await readChildRecords(unseen as unknown as Db, SCHOOL, { studentId: CHILD, today: "2026-11-03" });
    expect([blank?.values["child.joined"], blank?.values["child.joined_class"], blank?.whyEmpty]).toEqual([null, null, undefined]);
    const noClass = joinedLate({
      "student_admissions.select": { data: [{ admitted_on: "2026-10-01", class_level_id: null, left_on: null, leaving_reason: null, entered_in_error_at: null }] },
    });
    const day = await readChildRecords(noClass as unknown as Db, SCHOOL, { studentId: CHILD, today: "2026-11-03" });
    expect([day?.values["child.joined"], day?.values["child.joined_class"]]).toEqual(["1 October 2026", null]);
    expect(noClass.callsFor("class_levels")).toEqual([]);
    // A report card fills the same day from the same admissions, never from the first place.
    const term = createMockSupabase({
      responses: responses({
        "student_admissions.select": { data: [{ admitted_on: "2026-08-12", class_level_id: "cl-6", left_on: null, leaving_reason: null, entered_in_error_at: null }] },
        "class_levels.select": classLevels,
      }),
    });
    const card = await read(term);
    expect([card?.values["child.joined"], card?.values["child.joined_class"]]).toEqual(["12 August 2026", "6"]);
    const hidden = await read(createMockSupabase({ responses: responses({ "student_admissions.select": { data: [] } }) }));
    expect([hidden?.values["child.joined"], hidden?.values["child.joined_class"]]).toEqual([null, null]);
  });

  it("throws when the Class Meera joined cannot be read, so neither her certificate nor her report card says No record yet for a Class Rahat has (#1873)", async () => {
    const admission = { data: [{ admitted_on: "2026-08-12", class_level_id: "cl-6", left_on: null, leaving_reason: null, entered_in_error_at: null }] };
    const failed = { data: null, error: { code: "42501", message: "permission denied" } };
    const certificate = joinedLate({ "student_admissions.select": admission, "class_levels.select": failed });
    await expect(readChildRecords(certificate as unknown as Db, SCHOOL, { studentId: CHILD, today: "2026-11-03" })).rejects.toThrow();
    await expect(read(createMockSupabase({ responses: responses({ "student_admissions.select": admission, "class_levels.select": failed }) }))).rejects.toThrow();
  });

  it("gives nothing for a child who never had a place or isn't the school's, and throws on a failed read", async () => {
    const never = joinedLate({ "enrollments.select": { data: [] } });
    expect(await readChildRecords(never as unknown as Db, SCHOOL, { studentId: CHILD, today: "2026-11-03" })).toBeNull();
    const stranger = joinedLate({ "students.select": { data: null } });
    expect(await readChildRecords(stranger as unknown as Db, SCHOOL, { studentId: CHILD, today: "2026-11-03" })).toBeNull();
    const broken = joinedLate({ "enrollments.select": { data: null, error: { code: "42501", message: "permission denied" } } });
    await expect(readChildRecords(broken as unknown as Db, SCHOOL, { studentId: CHILD, today: "2026-11-03" })).rejects.toThrow();
  });
});
