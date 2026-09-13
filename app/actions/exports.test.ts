import { describe, it, expect, vi, beforeEach } from "vitest";

// The CSV/XLSX format builders are tested in their own files (csv.test.ts,
// xlsx.test.ts). Mock them here so this file tests exportMarks's own
// orchestration — auth, scoping, not-found handling, row mapping, the
// filename fallback, and the XLSX-failure path.
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/csv", () => ({
  buildMarksCSV: vi.fn(),
  sanitizeFilename: vi.fn(),
}));
vi.mock("@/lib/xlsx", () => ({ buildMarksXLSX: vi.fn() }));

import { exportMarks } from "./exports";
import { createClient } from "@/lib/supabase/server";
import { buildMarksCSV, sanitizeFilename } from "@/lib/csv";
import { buildMarksXLSX } from "@/lib/xlsx";
import {
  createMockSupabase,
  type MockSupabase,
  type MockResponses,
} from "@/lib/test-utils/supabase-mock";

const mockedCreateClient = vi.mocked(createClient);
const mockedBuildCSV = vi.mocked(buildMarksCSV);
const mockedSanitize = vi.mocked(sanitizeFilename);
const mockedBuildXLSX = vi.mocked(buildMarksXLSX);

const FAKE_XLSX_BUFFER = new ArrayBuffer(8);

function setupClient(supabase: MockSupabase) {
  mockedCreateClient.mockResolvedValue(supabase as never);
}

// The four rows exportMarks fetches. classes + assessments resolve as
// single objects (.maybeSingle()); students + marks resolve as arrays.
// s1 has a submitted mark, s2 is absent, s3 has no mark row at all.
function defaultResponses(): MockResponses {
  return {
    // currentSchoolId() reads the signed-in user's staff membership.
    "staff.select": {
      data: [{ id: "st1", school_id: "school-1", role: "principal" }],
      error: null,
    },
    "classes.select": { data: { name: "Class 8 A" }, error: null },
    // max_marks is numeric(6,2) — PostgREST delivers it as a STRING. Mirror
    // that so the Number() coercion in exportMarks is actually exercised.
    "assessments.select": {
      data: { name: "PT1", max_marks: "50" },
      error: null,
    },
    "class_roster.select": {
      data: [
        { id: "s1", roll_no: "1", admission_no: "4521", full_name: "Aarav", position: 1 },
        { id: "s2", roll_no: "2", admission_no: "4522", full_name: "Diya", position: 2 },
        { id: "s3", roll_no: "3", admission_no: "4523", full_name: "Rohan", position: 3 },
      ],
      error: null,
    },
    "marks.select": {
      data: [
        { student_id: "s1", obtained_marks: 30, status: "submitted" },
        { student_id: "s2", obtained_marks: null, status: "absent" },
      ],
      error: null,
    },
  };
}

beforeEach(() => {
  mockedCreateClient.mockReset();
  mockedBuildCSV.mockReset();
  mockedBuildCSV.mockReturnValue("ROLL,NAME\n1,Aarav");
  mockedSanitize.mockReset();
  mockedSanitize.mockImplementation((s: string) => s);
  mockedBuildXLSX.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

// ---- Auth + not-found -----------------------------------------------------

describe("exportMarks — auth & not-found", () => {
  it("returns 'Sign in again.' when there is no user", async () => {
    setupClient(createMockSupabase({ user: null }));
    const r = await exportMarks("c1", "a1", "csv");
    expect(r).toEqual({ ok: false, error: "Sign in again." });
  });

  it("returns 'Class not found.' when the class row is missing", async () => {
    setupClient(
      createMockSupabase({
        user: { id: "t1" },
        responses: {
          ...defaultResponses(),
          "classes.select": { data: null, error: null },
        },
      }),
    );
    const r = await exportMarks("c1", "a1", "csv");
    expect(r).toEqual({ ok: false, error: "Class not found." });
  });

  it("returns 'Assessment not found.' when the assessment row is missing", async () => {
    setupClient(
      createMockSupabase({
        user: { id: "t1" },
        responses: {
          ...defaultResponses(),
          "assessments.select": { data: null, error: null },
        },
      }),
    );
    const r = await exportMarks("c1", "a1", "csv");
    expect(r).toEqual({ ok: false, error: "Assessment not found." });
  });
});

// ---- CSV ------------------------------------------------------------------

describe("exportMarks — CSV", () => {
  it("returns an ok CSV result with filename and content on the happy path", async () => {
    setupClient(
      createMockSupabase({ user: { id: "t1" }, responses: defaultResponses() }),
    );
    mockedBuildCSV.mockReturnValue("ROLL,NAME\n1,Aarav");

    const r = await exportMarks("c1", "a1", "csv");

    expect(r).toEqual({
      ok: true,
      format: "csv",
      filename: "Class 8 A-PT1.csv",
      csv: "ROLL,NAME\n1,Aarav",
    });
    expect(mockedBuildCSV).toHaveBeenCalledWith(expect.any(Array), 50);
  });

  it("maps each student to the correct export-row status", async () => {
    setupClient(
      createMockSupabase({ user: { id: "t1" }, responses: defaultResponses() }),
    );

    await exportMarks("c1", "a1", "csv");

    const rows = mockedBuildCSV.mock.calls[0]![0];
    expect(rows).toEqual([
      expect.objectContaining({
        full_name: "Aarav",
        status: "submitted",
        obtained_marks: 30,
      }),
      expect.objectContaining({
        full_name: "Diya",
        status: "absent",
        obtained_marks: null,
      }),
      expect.objectContaining({
        full_name: "Rohan",
        status: "not_entered",
        obtained_marks: null,
      }),
    ]);
  });

  it("falls back to a default filename fragment when a name sanitizes to empty", async () => {
    setupClient(
      createMockSupabase({ user: { id: "t1" }, responses: defaultResponses() }),
    );
    // e.g. a Devanagari-only class name → sanitizeFilename returns "".
    mockedSanitize.mockImplementation((s: string) =>
      s === "Class 8 A" ? "" : s,
    );

    const r = await exportMarks("c1", "a1", "csv");

    expect(r).toEqual(
      expect.objectContaining({ ok: true, filename: "class-PT1.csv" }),
    );
  });
});

// ---- XLSX -----------------------------------------------------------------

describe("exportMarks — XLSX", () => {
  it("returns an ok XLSX result with base64 content on the happy path", async () => {
    setupClient(
      createMockSupabase({ user: { id: "t1" }, responses: defaultResponses() }),
    );
    mockedBuildXLSX.mockResolvedValue(FAKE_XLSX_BUFFER);

    const r = await exportMarks("c1", "a1", "xlsx");

    expect(r).toEqual({
      ok: true,
      format: "xlsx",
      filename: "Class 8 A-PT1.xlsx",
      base64: Buffer.from(FAKE_XLSX_BUFFER).toString("base64"),
    });
    // max_marks reaches the builder as a coerced number, not the string "50".
    expect(mockedBuildXLSX).toHaveBeenCalledWith(
      expect.any(Array),
      expect.objectContaining({ maxMarks: 50 }),
    );
  });

  it("returns a graceful CSV-fallback error when the XLSX build throws", async () => {
    setupClient(
      createMockSupabase({ user: { id: "t1" }, responses: defaultResponses() }),
    );
    mockedBuildXLSX.mockRejectedValue(new Error("exceljs blew up"));

    const r = await exportMarks("c1", "a1", "xlsx");

    expect(r).toEqual({
      ok: false,
      error: "Couldn't build the Excel file. Try the CSV download instead.",
    });
  });
});

// ---- Query errors are surfaced, not swallowed ----------------------------

describe("exportMarks — query errors", () => {
  it("surfaces a roster-query error instead of a silent partial export", async () => {
    setupClient(
      createMockSupabase({
        user: { id: "t1" },
        responses: {
          ...defaultResponses(),
          "class_roster.select": { data: null, error: { message: "boom" } },
        },
      }),
    );

    const r = await exportMarks("c1", "a1", "csv");

    expect(r).toEqual({
      ok: false,
      error: "Couldn't load the data to export. Try again in a moment.",
    });
  });

  it("surfaces a marks-query error", async () => {
    setupClient(
      createMockSupabase({
        user: { id: "t1" },
        responses: {
          ...defaultResponses(),
          "marks.select": { data: null, error: { message: "boom" } },
        },
      }),
    );

    const r = await exportMarks("c1", "a1", "csv");

    expect(r).toEqual({
      ok: false,
      error: "Couldn't load the data to export. Try again in a moment.",
    });
  });
});

// ---- Defense in depth ----------------------------------------------------

describe("exportMarks — school_id scoping", () => {
  it("scopes all four queries by school_id (defense in depth on RLS)", async () => {
    const supabase = createMockSupabase({
      user: { id: "teacher-9" },
      responses: defaultResponses(),
    });
    setupClient(supabase);

    await exportMarks("c1", "a1", "csv");

    for (const table of ["classes", "assessments", "class_roster", "marks"]) {
      const eqCalls = supabase
        .callsFor(table)
        .filter((c) => c.method === "eq");
      expect(eqCalls.map((c) => c.args)).toContainEqual([
        "school_id",
        "school-1",
      ]);
    }
  });
});
