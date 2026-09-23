import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import {
  addStudent,
  bulkInsertStudents,
  updateStudent,
  archiveStudent,
  restoreStudent,
} from "./students";
import { createClient } from "@/lib/supabase/server";
import { revalidatePath } from "next/cache";
import {
  createMockSupabase,
  type MockSupabase,
} from "@/lib/test-utils/supabase-mock";

const mockedCreateClient = vi.mocked(createClient);
const mockedRevalidatePath = vi.mocked(revalidatePath);

function setupClient(supabase: MockSupabase) {
  mockedCreateClient.mockResolvedValue(supabase as never);
}

beforeEach(() => {
  mockedCreateClient.mockReset();
  mockedRevalidatePath.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

// ---- bulkInsertStudents ---------------------------------------------------

describe("bulkInsertStudents", () => {
  it("returns 'No students to add.' on empty input", async () => {
    const supabase = createMockSupabase({ user: { id: "t1" } });
    setupClient(supabase);

    const r = await bulkInsertStudents("c1", []);

    expect(r).toEqual({ ok: false, error: "No students to add." });
    expect(supabase.callsFor("students")).toHaveLength(0);
  });

  it("returns 'Sign in again.' when no user", async () => {
    const supabase = createMockSupabase({ user: null });
    setupClient(supabase);

    const r = await bulkInsertStudents("c1", [{ full_name: "Aarav" }]);

    expect(r).toEqual({ ok: false, error: "Sign in again." });
    expect(supabase.callsFor("students")).toHaveLength(0);
  });

  it("rejects batches larger than 200 rows before any DB call", async () => {
    // Defense against a runaway import (or a stolen-session abuser) calling
    // the action directly from devtools, bypassing the per-user rate limit
    // on /api/parse-roster.
    const supabase = createMockSupabase({ user: { id: "t1" } });
    setupClient(supabase);

    const tooMany = Array.from({ length: 201 }, (_, i) => ({
      full_name: `Student ${i + 1}`,
    }));
    const r = await bulkInsertStudents("c1", tooMany);

    expect(r).toEqual({
      ok: false,
      error: "Too many at once. Split into batches of 200 or fewer.",
    });
    // The cap gates everything — no auth fetch, no DB call.
    expect(supabase.callsFor("students")).toHaveLength(0);
  });

  it("rejects a batch when one row's name exceeds the length cap, with a row-pointing error", async () => {
    // Row 3 (1-indexed) of the input has an over-long name. The action
    // should stop before any DB call and surface the row number so a
    // direct API caller can find which one to fix. Normal users go
    // through the import review UI which shows overlong fields visually.
    const supabase = createMockSupabase({ user: { id: "t1" } });
    setupClient(supabase);

    const r = await bulkInsertStudents("c1", [
      { full_name: "Aarav" },
      { full_name: "Bhavna" },
      { full_name: "a".repeat(81) }, // Row 3 — over limit
      { full_name: "Diya" },
    ]);

    expect(r).toEqual({ ok: false, error: "Row 3: name is too long." });
    expect(supabase.callsFor("students")).toHaveLength(0);
  });

  it("rejects a batch when one row's admission_no exceeds the cap", async () => {
    // Stops at first offender; field-specific microcopy.
    const supabase = createMockSupabase({ user: { id: "t1" } });
    setupClient(supabase);

    const r = await bulkInsertStudents("c1", [
      { full_name: "Aarav", admission_no: "1".repeat(33) },
    ]);

    expect(r).toEqual({
      ok: false,
      error: "Row 1: admission number is too long.",
    });
    expect(supabase.callsFor("students")).toHaveLength(0);
  });

  it("accepts a batch of exactly 200 (boundary case)", async () => {
    const supabase = createMockSupabase({
      user: { id: "t1" },
      responses: {
        "staff.select": {
          data: [{ id: "st1", school_id: "school-1", role: "principal" }],
          error: null,
        },
        "classes.select": { data: { division: "primary" }, error: null },
        // nextPosition lookup (per-enrollment concept).
        "enrollments.select": { data: { position: 0 }, error: null },
        "students.insert": { data: { id: "s1" }, error: null },
        "enrollments.insert": { error: null },
      },
    });
    setupClient(supabase);

    const exactly200 = Array.from({ length: 200 }, (_, i) => ({
      full_name: `Student ${i + 1}`,
    }));
    const r = await bulkInsertStudents("c1", exactly200);

    expect(r).toEqual({ ok: true, count: 200 });
  });

  it("returns 'Every row needs a name.' when every row has a whitespace-only name", async () => {
    const supabase = createMockSupabase({ user: { id: "t1" } });
    setupClient(supabase);

    const r = await bulkInsertStudents("c1", [
      { full_name: "  " },
      { full_name: "" },
      { full_name: "\t\n" },
    ]);

    expect(r).toEqual({ ok: false, error: "Every row needs a name." });
    // Server-side filter rejects before any DB write.
    expect(
      supabase.callsFor("students").filter((c) => c.method === "insert"),
    ).toHaveLength(0);
  });

  it("inserts the right shape with sequential positions starting at nextPosition", async () => {
    const supabase = createMockSupabase({
      user: { id: "t1" },
      responses: {
        "staff.select": {
          data: [{ id: "st1", school_id: "school-1", role: "principal" }],
          error: null,
        },
        // nextPosition lookup returns position=5, so new rows start at 6.
        "classes.select": { data: { division: "primary" }, error: null },
        "enrollments.select": { data: { position: 5 }, error: null },
        "students.insert": { data: { id: "s1" }, error: null },
        "enrollments.insert": { error: null },
      },
    });
    setupClient(supabase);

    const r = await bulkInsertStudents("c1", [
      {
        full_name: "  Aarav  ",
        roll_no: "  01  ",
        admission_no: "  4521  ",
      },
      { full_name: "Bhavna", roll_no: "02", father_name: "  Ravi  " },
      // Whitespace-only row is filtered out before insert.
      { full_name: "   " },
      { full_name: "Chirag", date_of_birth: "2014-05-12" },
    ]);

    expect(r).toEqual({ ok: true, count: 3 });

    // The durable student record carries identity fields only — class_id,
    // roll_no and position now live on the enrollment. One insert per row.
    const studentInserts = supabase
      .callsFor("students")
      .filter((c) => c.method === "insert");
    expect(studentInserts.map((c) => c.args[0])).toEqual([
      {
        school_id: "school-1",
        division: "primary",
        full_name: "Aarav",
        admission_no: "4521", // trimmed
        father_name: null,
        mother_name: null,
        date_of_birth: null,
      },
      {
        school_id: "school-1",
        division: "primary",
        full_name: "Bhavna",
        admission_no: null,
        father_name: "Ravi",
        mother_name: null,
        date_of_birth: null,
      },
      {
        school_id: "school-1",
        division: "primary",
        full_name: "Chirag",
        admission_no: null,
        father_name: null,
        mother_name: null,
        date_of_birth: "2014-05-12",
      },
    ]);

    // The enrollment carries class membership, roll_no and the sequential
    // position (starting at nextPosition + 1 = 6).
    const enrollInserts = supabase
      .callsFor("enrollments")
      .filter((c) => c.method === "insert");
    expect(enrollInserts.map((c) => c.args[0])).toEqual([
      {
        school_id: "school-1",
        student_id: "s1",
        class_id: "c1",
        division: "primary",
        roll_no: "01",
        position: 6,
      },
      {
        school_id: "school-1",
        student_id: "s1",
        class_id: "c1",
        division: "primary",
        roll_no: "02",
        position: 7,
      },
      {
        school_id: "school-1",
        student_id: "s1",
        class_id: "c1",
        division: "primary",
        roll_no: null,
        position: 8,
      },
    ]);

    expect(mockedRevalidatePath).toHaveBeenCalledWith("/[school]", "layout");
  });

  it("starts at position 1 when the class has no students yet", async () => {
    const supabase = createMockSupabase({
      user: { id: "t1" },
      // nextPosition returns null when the lookup finds no rows; action
      // should fall back to position 1.
      responses: {
        "staff.select": {
          data: [{ id: "st1", school_id: "school-1", role: "principal" }],
          error: null,
        },
        "classes.select": { data: { division: "primary" }, error: null },
        "enrollments.select": { data: null, error: null },
        "students.insert": { data: { id: "s1" }, error: null },
        "enrollments.insert": { error: null },
      },
    });
    setupClient(supabase);

    await bulkInsertStudents("c1", [
      { full_name: "Aarav" },
      { full_name: "Bhavna" },
    ]);

    // Position now lives on the enrollment, one insert per row.
    const enrollInserts = supabase
      .callsFor("enrollments")
      .filter((c) => c.method === "insert");
    const rows = enrollInserts.map((c) => c.args[0] as { position: number });
    expect(rows.map((r) => r.position)).toEqual([1, 2]);
  });

  it("returns 'Couldn't import the roster.' on DB failure", async () => {
    const supabase = createMockSupabase({
      user: { id: "t1" },
      responses: {
        "staff.select": {
          data: [{ id: "st1", school_id: "school-1", role: "principal" }],
          error: null,
        },
        "classes.select": { data: { division: "primary" }, error: null },
        "enrollments.select": { data: { position: 0 }, error: null },
        "students.insert": { data: null, error: { message: "boom" } },
      },
    });
    setupClient(supabase);

    const r = await bulkInsertStudents("c1", [{ full_name: "Aarav" }]);

    expect(r).toEqual({
      ok: false,
      error: "Couldn't import the roster. Try again.",
    });
    expect(mockedRevalidatePath).not.toHaveBeenCalled();
  });

  it("silently strips invalid DOBs to null instead of rejecting the whole batch", async () => {
    // The AI parser sometimes returns ambiguous formats like "12-05-2014" or
    // "2014/05/12". Postgres rejects those — losing 35 imports over a date
    // typo is worse UX than dropping the bad DOB to null. Teacher can edit
    // the missing DOB later via the roster row UI.
    const supabase = createMockSupabase({
      user: { id: "t1" },
      responses: {
        "staff.select": {
          data: [{ id: "st1", school_id: "school-1", role: "principal" }],
          error: null,
        },
        "classes.select": { data: { division: "primary" }, error: null },
        "enrollments.select": { data: { position: 0 }, error: null },
        "students.insert": { data: { id: "s1" }, error: null },
        "enrollments.insert": { error: null },
      },
    });
    setupClient(supabase);

    const r = await bulkInsertStudents("c1", [
      { full_name: "Aarav", date_of_birth: "2014-05-12" }, // valid ISO — kept
      { full_name: "Bhavna", date_of_birth: "12-05-2014" }, // ambiguous — stripped
      { full_name: "Chirag", date_of_birth: "not a date at all" }, // garbage — stripped
      { full_name: "Diya", date_of_birth: "2014-02-30" }, // impossible day — stripped
      { full_name: "Esha", date_of_birth: null }, // missing — kept null
    ]);

    expect(r).toEqual({ ok: true, count: 5 });

    // DOB lives on the durable student record; one insert per row now.
    const rows = supabase
      .callsFor("students")
      .filter((c) => c.method === "insert")
      .map(
        (c) =>
          c.args[0] as { full_name: string; date_of_birth: string | null },
      );
    expect(rows.map((row) => [row.full_name, row.date_of_birth])).toEqual([
      ["Aarav", "2014-05-12"],
      ["Bhavna", null],
      ["Chirag", null],
      ["Diya", null],
      ["Esha", null],
    ]);
  });

  it("rejects when the class doesn't belong to the school (forged classId)", async () => {
    const supabase = createMockSupabase({
      user: { id: "t1" },
      responses: {
        "staff.select": {
          data: [{ id: "st1", school_id: "school-1", role: "principal" }],
          error: null,
        },
        "classes.select": { data: null },
      },
    });
    setupClient(supabase);

    const r = await bulkInsertStudents("c-not-mine", [{ full_name: "Aarav" }]);

    expect(r).toEqual({ ok: false, error: "That class doesn't exist." });
    expect(
      supabase.callsFor("students").filter((c) => c.method === "insert"),
    ).toHaveLength(0);
  });

  it("rolls back and fails on a unique-position conflict from the enrollment insert", async () => {
    // A concurrent single add can land inside our contiguous range; the
    // unique(class_id, position) constraint rejects the enrollment (23505).
    // Bulk import doesn't retry — it compensates by deleting the students
    // created so far (their enrollments cascade) and surfaces the friendly
    // error (audit L14/L15).
    let enrollAttempts = 0;
    const supabase = createMockSupabase({
      user: { id: "t1" },
      responses: {
        "staff.select": {
          data: [{ id: "st1", school_id: "school-1", role: "principal" }],
          error: null,
        },
        "classes.select": { data: { division: "primary" }, error: null },
        "enrollments.select": { data: { position: 0 }, error: null },
        "students.insert": { data: { id: "s1" }, error: null },
        "enrollments.insert": () => {
          enrollAttempts++;
          // Second row's enrollment collides with a concurrent insert.
          return enrollAttempts === 2
            ? { error: { code: "23505", message: "duplicate key" } }
            : { error: null };
        },
      },
    });
    setupClient(supabase);

    const r = await bulkInsertStudents("c1", [
      { full_name: "A" },
      { full_name: "B" },
    ]);

    expect(r).toEqual({
      ok: false,
      error: "Couldn't import the roster. Try again.",
    });
    // Both enrollment inserts were attempted before the conflict surfaced.
    expect(enrollAttempts).toBe(2);
    // The created students are rolled back (delete .in their ids).
    const deletes = supabase
      .callsFor("students")
      .filter((c) => c.method === "delete");
    expect(deletes).toHaveLength(1);
    expect(mockedRevalidatePath).not.toHaveBeenCalled();
  });
});

// ---- addStudent -----------------------------------------------------------

describe("addStudent", () => {
  it("returns 'Sign in again.' when no user", async () => {
    const supabase = createMockSupabase({ user: null });
    setupClient(supabase);

    const r = await addStudent("c1", { full_name: "Aarav" });

    expect(r).toEqual({ ok: false, error: "Sign in again." });
    expect(supabase.callsFor("students")).toHaveLength(0);
  });

  it("returns 'A name is required.' on empty/whitespace name", async () => {
    const supabase = createMockSupabase({ user: { id: "t1" } });
    setupClient(supabase);

    const r = await addStudent("c1", { full_name: "   " });

    expect(r).toEqual({ ok: false, error: "A name is required." });
    expect(
      supabase.callsFor("students").filter((c) => c.method === "insert"),
    ).toHaveLength(0);
  });

  it("rejects an over-long name with field-specific microcopy and zero DB calls", async () => {
    // Length caps live in lib/text-input.ts. fullName limit is 80; an 81-char
    // name should fail the length check before reaching the DB.
    const supabase = createMockSupabase({ user: { id: "t1" } });
    setupClient(supabase);

    const r = await addStudent("c1", { full_name: "a".repeat(81) });

    expect(r).toEqual({ ok: false, error: "That name is too long." });
    expect(supabase.callsFor("students")).toHaveLength(0);
  });

  it("rejects an over-long admission_no with admission-specific microcopy", async () => {
    // admissionNo limit is 32. 33 chars triggers the admission_no branch.
    const supabase = createMockSupabase({ user: { id: "t1" } });
    setupClient(supabase);

    const r = await addStudent("c1", {
      full_name: "Aarav",
      admission_no: "1".repeat(33),
    });

    expect(r).toEqual({
      ok: false,
      error: "That admission number is too long.",
    });
    expect(supabase.callsFor("students")).toHaveLength(0);
  });

  it("rejects an over-long roll_no", async () => {
    // rollNo limit is 16. 17 chars triggers the rejection.
    const supabase = createMockSupabase({ user: { id: "t1" } });
    setupClient(supabase);

    const r = await addStudent("c1", {
      full_name: "Aarav",
      roll_no: "1".repeat(17),
    });

    expect(r).toEqual({ ok: false, error: "That roll number is too long." });
  });

  it("checks length on the trimmed value (whitespace doesn't count)", async () => {
    // 70-char name with 20 surrounding spaces = 90 chars raw, 70 trimmed.
    // Trimmed length fits the 80 limit; it should NOT fail on length.
    const supabase = createMockSupabase({
      user: { id: "t1" },
      responses: {
        "staff.select": {
          data: [{ id: "st1", school_id: "school-1", role: "principal" }],
          error: null,
        },
        "classes.select": { data: { division: "primary" }, error: null },
        "enrollments.select": { data: { position: 0 }, error: null },
        "students.insert": { data: { id: "s1" }, error: null },
        "enrollments.insert": { error: null },
      },
    });
    setupClient(supabase);

    const r = await addStudent("c1", {
      full_name: `${" ".repeat(10)}${"a".repeat(70)}${" ".repeat(10)}`,
    });

    expect(r).toEqual({ ok: true, id: "s1" });
  });

  it("rejects invalid DOB before hitting the DB (manual entry — clear feedback)", async () => {
    const supabase = createMockSupabase({ user: { id: "t1" } });
    setupClient(supabase);

    const r = await addStudent("c1", {
      full_name: "Aarav",
      date_of_birth: "12-05-2014",
    });

    expect(r).toEqual({
      ok: false,
      error: "That birth date doesn't look right.",
    });
    // Validation gates the DB call — no insert attempted.
    expect(
      supabase.callsFor("students").filter((c) => c.method === "insert"),
    ).toHaveLength(0);
  });

  it("returns the new id on success and revalidates the roster", async () => {
    const supabase = createMockSupabase({
      user: { id: "t1" },
      responses: {
        "staff.select": {
          data: [{ id: "st1", school_id: "school-1", role: "principal" }],
          error: null,
        },
        "classes.select": { data: { division: "primary" }, error: null },
        "enrollments.select": { data: { position: 9 }, error: null },
        "students.insert": { data: { id: "new-student-id" }, error: null },
        "enrollments.insert": { error: null },
      },
    });
    setupClient(supabase);

    const r = await addStudent("c1", {
      full_name: "  Aarav  ",
      roll_no: "01",
      admission_no: "  4521  ",
    });

    expect(r).toEqual({ ok: true, id: "new-student-id" });

    // The durable student carries identity only — class_id/roll_no/position
    // moved to the enrollment.
    const insert = supabase
      .callsFor("students")
      .find((c) => c.method === "insert");
    expect(insert?.args[0]).toEqual({
      school_id: "school-1",
      division: "primary",
      full_name: "Aarav",
      admission_no: "4521", // trimmed
      father_name: null,
      mother_name: null,
      date_of_birth: null,
    });

    // The enrollment carries class membership, roll_no and position
    // (nextPosition 9 + 1 = 10).
    const enroll = supabase
      .callsFor("enrollments")
      .find((c) => c.method === "insert");
    expect(enroll?.args[0]).toEqual({
      school_id: "school-1",
      student_id: "new-student-id",
      class_id: "c1",
      division: "primary",
      roll_no: "01",
      position: 10,
    });

    expect(mockedRevalidatePath).toHaveBeenCalledWith("/[school]", "layout");
  });

  it("returns generic add-student microcopy on DB error", async () => {
    const supabase = createMockSupabase({
      user: { id: "t1" },
      responses: {
        "staff.select": {
          data: [{ id: "st1", school_id: "school-1", role: "principal" }],
          error: null,
        },
        "classes.select": { data: { division: "primary" }, error: null },
        "enrollments.select": { data: { position: 0 }, error: null },
        "students.insert": { data: null, error: { message: "boom" } },
      },
    });
    setupClient(supabase);

    const r = await addStudent("c1", { full_name: "Aarav" });

    expect(r).toEqual({
      ok: false,
      error: "Couldn't add the student. Try again.",
    });
    expect(mockedRevalidatePath).not.toHaveBeenCalled();
  });

  it("rejects when the class doesn't belong to the school (forged classId)", async () => {
    // ownsClass finds nothing → a forged/foreign classId is refused before
    // nextPosition or insert. The DB composite FK is the backstop.
    const supabase = createMockSupabase({
      user: { id: "t1" },
      responses: {
        "staff.select": {
          data: [{ id: "st1", school_id: "school-1", role: "principal" }],
          error: null,
        },
        "classes.select": { data: null },
      },
    });
    setupClient(supabase);

    const r = await addStudent("c-not-mine", { full_name: "Aarav" });

    expect(r).toEqual({ ok: false, error: "That class doesn't exist." });
    expect(
      supabase.callsFor("students").filter((c) => c.method === "insert"),
    ).toHaveLength(0);
  });

  it("computes nextPosition over ALL enrollments (no valid_to filter)", async () => {
    // M1: counting only active rows let a left/archived student's slot be
    // reused, so a later restore produced two students at the same position.
    // nextPosition now queries enrollments and must NOT filter by valid_to.
    const supabase = createMockSupabase({
      user: { id: "t1" },
      responses: {
        "staff.select": {
          data: [{ id: "st1", school_id: "school-1", role: "principal" }],
          error: null,
        },
        "classes.select": { data: { division: "primary" }, error: null },
        "enrollments.select": { data: { position: 7 }, error: null },
        "students.insert": { data: { id: "s1" }, error: null },
        "enrollments.insert": { error: null },
      },
    });
    setupClient(supabase);

    await addStudent("c1", { full_name: "Aarav" });

    // The nextPosition lookup (the enrollments select) carries no valid_to
    // restriction, so a freed slot is never reused.
    const validToFilter = supabase
      .callsFor("enrollments")
      .find((c) => c.method === "is" && c.args[0] === "valid_to");
    expect(validToFilter).toBeUndefined();
  });

  it("retries once with a fresh position on a unique-position conflict", async () => {
    // The student record is created once; the position conflict now lands on
    // the enrollment insert. A 23505 there recomputes the position and retries
    // the enrollment once.
    let enrollAttempts = 0;
    const supabase = createMockSupabase({
      user: { id: "t1" },
      responses: {
        "staff.select": {
          data: [{ id: "st1", school_id: "school-1", role: "principal" }],
          error: null,
        },
        "classes.select": { data: { division: "primary" }, error: null },
        "enrollments.select": { data: { position: 5 }, error: null },
        "students.insert": { data: { id: "s-new" }, error: null },
        "enrollments.insert": () => {
          enrollAttempts++;
          return enrollAttempts === 1
            ? { error: { code: "23505", message: "duplicate key" } }
            : { error: null };
        },
      },
    });
    setupClient(supabase);

    const r = await addStudent("c1", { full_name: "Aarav" });

    expect(r).toEqual({ ok: true, id: "s-new" });
    expect(enrollAttempts).toBe(2);
    // The student was created exactly once (not per retry) and never deleted.
    expect(
      supabase.callsFor("students").filter((c) => c.method === "insert"),
    ).toHaveLength(1);
    expect(
      supabase.callsFor("students").filter((c) => c.method === "delete"),
    ).toHaveLength(0);
  });

  it("gives up after one retry if the position conflict persists", async () => {
    // The enrollment insert keeps colliding (23505). After the single retry
    // the action compensates by deleting the orphan student and fails.
    const supabase = createMockSupabase({
      user: { id: "t1" },
      responses: {
        "staff.select": {
          data: [{ id: "st1", school_id: "school-1", role: "principal" }],
          error: null,
        },
        "classes.select": { data: { division: "primary" }, error: null },
        "enrollments.select": { data: { position: 5 }, error: null },
        "students.insert": { data: { id: "s1" }, error: null },
        "enrollments.insert": {
          data: null,
          error: { code: "23505", message: "duplicate key" },
        },
      },
    });
    setupClient(supabase);

    const r = await addStudent("c1", { full_name: "Aarav" });

    expect(r).toEqual({
      ok: false,
      error: "Couldn't add the student. Try again.",
    });
    // The enrollment was attempted twice (initial + one retry).
    expect(
      supabase.callsFor("enrollments").filter((c) => c.method === "insert"),
    ).toHaveLength(2);
    // The orphan student is compensated away.
    expect(
      supabase.callsFor("students").filter((c) => c.method === "delete"),
    ).toHaveLength(1);
  });

  it("does not retry on a non-conflict DB error", async () => {
    // A non-23505 failure on the enrollment insert is not a position race, so
    // the retry loop breaks after one attempt; the orphan student is deleted.
    const supabase = createMockSupabase({
      user: { id: "t1" },
      responses: {
        "staff.select": {
          data: [{ id: "st1", school_id: "school-1", role: "principal" }],
          error: null,
        },
        "classes.select": { data: { division: "primary" }, error: null },
        "enrollments.select": { data: { position: 5 }, error: null },
        "students.insert": { data: { id: "s1" }, error: null },
        "enrollments.insert": { data: null, error: { message: "boom" } },
      },
    });
    setupClient(supabase);

    const r = await addStudent("c1", { full_name: "Aarav" });

    expect(r).toEqual({
      ok: false,
      error: "Couldn't add the student. Try again.",
    });
    // No retry: the enrollment insert ran exactly once.
    expect(
      supabase.callsFor("enrollments").filter((c) => c.method === "insert"),
    ).toHaveLength(1);
    expect(
      supabase.callsFor("students").filter((c) => c.method === "delete"),
    ).toHaveLength(1);
  });
});

// ---- updateStudent --------------------------------------------------------

describe("updateStudent", () => {
  it("returns 'Sign in again.' when no user", async () => {
    const supabase = createMockSupabase({ user: null });
    setupClient(supabase);

    const r = await updateStudent("s1", "c1", { full_name: "Aarav" });

    expect(r).toEqual({ ok: false, error: "Sign in again." });
    expect(supabase.callsFor("students")).toHaveLength(0);
  });

  it("short-circuits on an empty patch (no DB call, returns ok)", async () => {
    const supabase = createMockSupabase({ user: { id: "t1" } });
    setupClient(supabase);

    const r = await updateStudent("s1", "c1", {});

    expect(r).toEqual({ ok: true });
    expect(supabase.callsFor("students")).toHaveLength(0);
    // Empty-patch path skips revalidation too.
    expect(mockedRevalidatePath).not.toHaveBeenCalled();
  });

  it("trims string fields and scopes update by both id and school_id", async () => {
    const supabase = createMockSupabase({
      user: { id: "teacher-7" },
      responses: {
        "staff.select": {
          data: [{ id: "st1", school_id: "school-1", role: "principal" }],
          error: null,
        },
        "students.update": { data: [{ id: "s1" }], error: null },
        "enrollments.update": { data: [{ id: "e1" }], error: null },
      },
    });
    setupClient(supabase);

    const r = await updateStudent("s1", "c1", {
      full_name: "  Aarav  ",
      roll_no: "  03  ",
    });

    expect(r).toEqual({ ok: true });

    // Identity fields land on the durable student record.
    const update = supabase
      .callsFor("students")
      .find((c) => c.method === "update");
    expect(update?.args[0]).toEqual({
      full_name: "Aarav",
    });

    const eqCalls = supabase
      .callsFor("students")
      .filter((c) => c.method === "eq");
    expect(eqCalls.map((c) => c.args)).toContainEqual(["id", "s1"]);
    expect(eqCalls.map((c) => c.args)).toContainEqual([
      "school_id",
      "school-1",
    ]);

    // roll_no now lands on the active enrollment (scoped by student + class +
    // school, valid_to null).
    const enrollUpdate = supabase
      .callsFor("enrollments")
      .find((c) => c.method === "update");
    expect(enrollUpdate?.args[0]).toEqual({ roll_no: "03" });
    const enrollEqCalls = supabase
      .callsFor("enrollments")
      .filter((c) => c.method === "eq");
    expect(enrollEqCalls.map((c) => c.args)).toContainEqual(["student_id", "s1"]);
    expect(enrollEqCalls.map((c) => c.args)).toContainEqual(["class_id", "c1"]);
    expect(enrollEqCalls.map((c) => c.args)).toContainEqual([
      "school_id",
      "school-1",
    ]);

    expect(mockedRevalidatePath).toHaveBeenCalledWith("/[school]", "layout");
  });

  it("coerces empty roll_no to null (so DB doesn't store '')", async () => {
    const supabase = createMockSupabase({
      user: { id: "t1" },
      responses: {
        "staff.select": {
          data: [{ id: "st1", school_id: "school-1", role: "principal" }],
          error: null,
        },
        "enrollments.update": { data: [{ id: "e1" }], error: null },
      },
    });
    setupClient(supabase);

    await updateStudent("s1", "c1", { roll_no: "   " });

    // roll_no lives on the enrollment now.
    const update = supabase
      .callsFor("enrollments")
      .find((c) => c.method === "update");
    expect((update?.args[0] as { roll_no: unknown }).roll_no).toBeNull();
  });

  it("trims and saves admission_no, coerces empty admission_no to null", async () => {
    // Two-in-one: first verify the trim path lands the value, then verify
    // the empty-string path lands null. Mirrors the roll_no test pattern.
    const supabase = createMockSupabase({
      user: { id: "t1" },
      responses: {
        "staff.select": {
          data: [{ id: "st1", school_id: "school-1", role: "principal" }],
          error: null,
        },
        "students.update": { data: [{ id: "s1" }], error: null },
      },
    });
    setupClient(supabase);

    await updateStudent("s1", "c1", { admission_no: "  4521  " });
    const trimmedUpdate = supabase
      .callsFor("students")
      .filter((c) => c.method === "update")
      .at(-1);
    expect(
      (trimmedUpdate?.args[0] as { admission_no: unknown }).admission_no,
    ).toBe("4521");

    await updateStudent("s1", "c1", { admission_no: "   " });
    const emptyUpdate = supabase
      .callsFor("students")
      .filter((c) => c.method === "update")
      .at(-1);
    expect(
      (emptyUpdate?.args[0] as { admission_no: unknown }).admission_no,
    ).toBeNull();
  });

  it("rejects an over-long admission_no in patch", async () => {
    // updateStudent shares the length helper with addStudent — same
    // microcopy, same gate before any DB call.
    const supabase = createMockSupabase({ user: { id: "t1" } });
    setupClient(supabase);

    const r = await updateStudent("s1", "c1", {
      admission_no: "x".repeat(33),
    });

    expect(r).toEqual({
      ok: false,
      error: "That admission number is too long.",
    });
    expect(
      supabase.callsFor("students").filter((c) => c.method === "update"),
    ).toHaveLength(0);
  });

  it("rejects invalid DOB in patch with the same microcopy as addStudent", async () => {
    const supabase = createMockSupabase({ user: { id: "t1" } });
    setupClient(supabase);

    const r = await updateStudent("s1", "c1", {
      date_of_birth: "not a real date",
    });

    expect(r).toEqual({
      ok: false,
      error: "That birth date doesn't look right.",
    });
    expect(
      supabase.callsFor("students").filter((c) => c.method === "update"),
    ).toHaveLength(0);
  });

  it("returns 'Couldn't save the change.' on DB error", async () => {
    const supabase = createMockSupabase({
      user: { id: "t1" },
      responses: {
        "staff.select": {
          data: [{ id: "st1", school_id: "school-1", role: "principal" }],
          error: null,
        },
        "students.update": { error: { message: "boom" } },
      },
    });
    setupClient(supabase);

    const r = await updateStudent("s1", "c1", { full_name: "Aarav" });

    expect(r).toEqual({ ok: false, error: "Couldn't save the change." });
    expect(mockedRevalidatePath).not.toHaveBeenCalled();
  });

  it("reports not-found when the update matches zero rows (no phantom 'Saved.')", async () => {
    // Stale tab / already-removed / forged id: the update touches no rows.
    // PostgREST returns no error and an empty data array — the action must
    // surface "no longer exists" instead of reporting a save that didn't
    // happen, and must not revalidate.
    const supabase = createMockSupabase({
      user: { id: "t1" },
      responses: {
        "staff.select": {
          data: [{ id: "st1", school_id: "school-1", role: "principal" }],
          error: null,
        },
        "students.update": { data: [], error: null },
      },
    });
    setupClient(supabase);

    const r = await updateStudent("s-stale", "c1", { full_name: "Aarav" });

    expect(r).toEqual({ ok: false, error: "That student no longer exists." });
    expect(mockedRevalidatePath).not.toHaveBeenCalled();
  });

  it("refuses when the roll_no update matches zero rows, and records no event", async () => {
    // The active enrollment ended between page render and save (transfer,
    // archive, class change), so the `valid_to IS NULL` scope matches nothing.
    // PostgREST calls that a success with zero rows — without the check the
    // roll number would disappear behind an "ok". The identity edit above HAS
    // persisted, so the page is revalidated to show it, but the event is
    // skipped: student.updated's `fields` must never claim a roll_no that
    // never landed.
    const supabase = createMockSupabase({
      user: { id: "t1" },
      responses: {
        "staff.select": {
          data: [{ id: "st1", school_id: "school-1", role: "principal" }],
          error: null,
        },
        "students.update": { data: [{ id: "s1" }], error: null },
        "enrollments.update": { data: [], error: null },
        "events.insert": { error: null },
      },
    });
    setupClient(supabase);

    const r = await updateStudent("s1", "c1", {
      full_name: "Aarav",
      roll_no: "03",
    });

    expect(r).toEqual({
      ok: false,
      error: "That enrollment has ended. Refresh and try again.",
    });
    expect(
      supabase.callsFor("events").filter((c) => c.method === "insert"),
    ).toHaveLength(0);
    // The identity half did persist, so the page must be refreshed to show it.
    expect(mockedRevalidatePath).toHaveBeenCalledWith("/[school]", "layout");
  });

  it("records student.updated with roll_no in fields when the enrollment matches", async () => {
    const supabase = createMockSupabase({
      user: { id: "t1" },
      responses: {
        "staff.select": {
          data: [{ id: "st1", school_id: "school-1", role: "principal" }],
          error: null,
        },
        "students.update": { data: [{ id: "s1" }], error: null },
        "enrollments.update": { data: [{ id: "e1" }], error: null },
        "events.insert": { error: null },
      },
    });
    setupClient(supabase);

    const r = await updateStudent("s1", "c1", {
      full_name: "Aarav",
      roll_no: "03",
    });

    expect(r).toEqual({ ok: true });

    const event = supabase
      .callsFor("events")
      .find((c) => c.method === "insert");
    const row = event!.args[0] as {
      action: string;
      payload: { fields: string[] };
    };
    expect(row.action).toBe("student.updated");
    expect(row.payload.fields).toEqual(["full_name", "roll_no"]);
    expect(mockedRevalidatePath).toHaveBeenCalledWith("/[school]", "layout");
  });
});

// ---- archiveStudent -------------------------------------------------------

describe("archiveStudent", () => {
  it("returns 'Sign in again.' when no user", async () => {
    const supabase = createMockSupabase({ user: null });
    setupClient(supabase);

    const r = await archiveStudent("s1");

    expect(r).toEqual({ ok: false, error: "Sign in again." });
    expect(supabase.callsFor("students")).toHaveLength(0);
  });

  it("sets archived_at to a non-null ISO string scoped by id and school_id", async () => {
    const supabase = createMockSupabase({
      user: { id: "teacher-9" },
      responses: {
        "staff.select": {
          data: [{ id: "st1", school_id: "school-1", role: "principal" }],
          error: null,
        },
        "students.update": { data: [{ id: "s1" }], error: null },
      },
    });
    setupClient(supabase);

    const before = Date.now();
    const r = await archiveStudent("s1");
    const after = Date.now();

    expect(r).toEqual({ ok: true });

    const update = supabase
      .callsFor("students")
      .find((c) => c.method === "update");
    const archivedAt = (update?.args[0] as { archived_at: string }).archived_at;
    expect(typeof archivedAt).toBe("string");
    // Roughly within the test window — confirms it's a real timestamp, not stubbed.
    const ts = Date.parse(archivedAt);
    expect(ts).toBeGreaterThanOrEqual(before);
    expect(ts).toBeLessThanOrEqual(after);

    const eqCalls = supabase
      .callsFor("students")
      .filter((c) => c.method === "eq");
    expect(eqCalls.map((c) => c.args)).toContainEqual(["id", "s1"]);
    expect(eqCalls.map((c) => c.args)).toContainEqual([
      "school_id",
      "school-1",
    ]);

    expect(mockedRevalidatePath).toHaveBeenCalledWith("/[school]", "layout");
  });

  it("returns 'Couldn't remove the student.' on DB error", async () => {
    const supabase = createMockSupabase({
      user: { id: "t1" },
      responses: {
        "staff.select": {
          data: [{ id: "st1", school_id: "school-1", role: "principal" }],
          error: null,
        },
        "students.update": { error: { message: "boom" } },
      },
    });
    setupClient(supabase);

    const r = await archiveStudent("s1");

    expect(r).toEqual({ ok: false, error: "Couldn't remove the student." });
    expect(mockedRevalidatePath).not.toHaveBeenCalled();
  });

  it("reports not-found when the update matches zero rows (no phantom success)", async () => {
    const supabase = createMockSupabase({
      user: { id: "t1" },
      responses: {
        "staff.select": {
          data: [{ id: "st1", school_id: "school-1", role: "principal" }],
          error: null,
        },
        "students.update": { data: [], error: null },
      },
    });
    setupClient(supabase);

    const r = await archiveStudent("s-stale");

    expect(r).toEqual({ ok: false, error: "That student no longer exists." });
    expect(mockedRevalidatePath).not.toHaveBeenCalled();
  });
});

// ---- restoreStudent -------------------------------------------------------

describe("restoreStudent", () => {
  it("returns 'Sign in again.' when no user", async () => {
    const supabase = createMockSupabase({ user: null });
    setupClient(supabase);

    const r = await restoreStudent("s1");

    expect(r).toEqual({ ok: false, error: "Sign in again." });
    expect(supabase.callsFor("students")).toHaveLength(0);
  });

  it("sets archived_at to null scoped by id and school_id, and revalidates both paths", async () => {
    const supabase = createMockSupabase({
      user: { id: "teacher-9" },
      responses: {
        "staff.select": {
          data: [{ id: "st1", school_id: "school-1", role: "principal" }],
          error: null,
        },
        "students.update": { data: [{ id: "s1" }], error: null },
      },
    });
    setupClient(supabase);

    const r = await restoreStudent("s1");

    expect(r).toEqual({ ok: true });

    const update = supabase
      .callsFor("students")
      .find((c) => c.method === "update");
    expect(update?.args[0]).toEqual({ archived_at: null });

    const eqCalls = supabase
      .callsFor("students")
      .filter((c) => c.method === "eq");
    expect(eqCalls.map((c) => c.args)).toContainEqual(["id", "s1"]);
    expect(eqCalls.map((c) => c.args)).toContainEqual([
      "school_id",
      "school-1",
    ]);

    // Revalidating the whole school subtree drops both the roster (so the
    // restored student reappears) and the profile page (so the banner clears).
    expect(mockedRevalidatePath).toHaveBeenCalledWith("/[school]", "layout");
  });

  it("returns 'Couldn't restore the student.' on DB error", async () => {
    const supabase = createMockSupabase({
      user: { id: "t1" },
      responses: {
        "staff.select": {
          data: [{ id: "st1", school_id: "school-1", role: "principal" }],
          error: null,
        },
        "students.update": { error: { message: "boom" } },
      },
    });
    setupClient(supabase);

    const r = await restoreStudent("s1");

    expect(r).toEqual({ ok: false, error: "Couldn't restore the student." });
    expect(mockedRevalidatePath).not.toHaveBeenCalled();
  });

  it("reports not-found when the restore matches zero rows (no phantom success)", async () => {
    // A forged / already-gone studentId matches no rows. Don't claim the
    // student was restored, and don't revalidate: PostgREST reports no error
    // for a zero-row match, so the action must check that a row came back.
    const supabase = createMockSupabase({
      user: { id: "t1" },
      responses: {
        "staff.select": {
          data: [{ id: "st1", school_id: "school-1", role: "principal" }],
          error: null,
        },
        "students.update": { data: [], error: null },
      },
    });
    setupClient(supabase);

    const r = await restoreStudent("s-stale");

    expect(r).toEqual({ ok: false, error: "That student no longer exists." });
    expect(mockedRevalidatePath).not.toHaveBeenCalled();
  });
});
