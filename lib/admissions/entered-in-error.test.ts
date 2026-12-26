import { describe, expect, it } from "vitest";
import { cleanErrorNote, ERROR_DAYS, ERROR_NOTE_MAX, placesHaveHistory, readAdmissionEntry, readTakenBackRecords, stillFresh } from "./entered-in-error";
import { createMockSupabase } from "@/lib/test-utils/supabase-mock";

/**
 * An admission entered in error (#575): the note tidied before anything is
 * sent, how long an admission stays fresh enough to take back, and what the
 * child's record reads of it. enter_admission_in_error() and its rules are
 * the database's, proven in the tenant-isolation suite.
 */

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const R = { schoolId: id(1), studentId: id(2) };

describe("the note on what went wrong", () => {
  it("is optional, tidied to one line and kept to 400 characters", () => {
    expect(cleanErrorNote("  Meant her twin,\n Kavya ")).toBe("Meant her twin, Kavya");
    expect(cleanErrorNote("   ")).toBeNull();
    expect(cleanErrorNote(null)).toBeNull();
    expect(cleanErrorNote(undefined)).toBeNull();
    expect(cleanErrorNote("x".repeat(ERROR_NOTE_MAX))).toHaveLength(ERROR_NOTE_MAX);
    expect(cleanErrorNote("x".repeat(ERROR_NOTE_MAX + 1))).toBeUndefined();
    expect(cleanErrorNote(42)).toBeUndefined();
  });
});

describe("how long an admission can be taken back", () => {
  it("is seven days from the day it was entered, once the child's first day has come", () => {
    expect(ERROR_DAYS).toBe(7);
    const entered = { enteredOn: "2026-11-10", firstDay: "2026-11-10" };
    expect(stillFresh(entered, "2026-11-10")).toBe(true);
    expect(stillFresh(entered, "2026-11-17")).toBe(true);
    expect(stillFresh(entered, "2026-11-18")).toBe(false);
  });

  it("is any time before the child's first day, however long ago it was entered", () => {
    const early = { enteredOn: "2026-01-15", firstDay: "2026-04-01" };
    expect(stillFresh(early, "2026-03-31")).toBe(true);
    // From the first day on, only the seven days count.
    expect(stillFresh(early, "2026-04-01")).toBe(false);
  });
});

describe("what the child's record reads", () => {
  const admission = (over: Record<string, unknown> = {}) => ({
    admitted_on: "2026-11-10",
    left_on: null,
    created_at: "2026-11-09T20:00:00Z",
    entered_in_error_at: null,
    entered_in_error_note: null,
    entered_in_error_admission_no: null,
    staff: null,
    ...over,
  });
  const db = (a: unknown, place: unknown[] = []) =>
    createMockSupabase({
      user: { id: "u" },
      responses: { "student_admissions.select": { data: a, error: null }, "enrollments.select": { data: place, error: null } },
    });

  it("an open admission: the day it was entered in India, and the child's first day", async () => {
    // 20:00 UTC on the 9th is the 10th in India; the place begins later than the admission.
    expect(await readAdmissionEntry(db(admission(), [{ valid_from: "2026-11-12", valid_to: null }]) as never, R)).toEqual({
      open: { enteredOn: "2026-11-10", firstDay: "2026-11-12" },
      error: null,
    });
    // In no Section yet: the first day is the day admitted.
    expect(await readAdmissionEntry(db(admission()) as never, R)).toEqual({ open: { enteredOn: "2026-11-10", firstDay: "2026-11-10" }, error: null });
  });

  it("an admission entered in error: when, by whom, why and the number given back", async () => {
    const taken = admission({
      left_on: "2026-11-10",
      entered_in_error_at: "2026-11-10T05:00:00Z",
      entered_in_error_note: "Meant her twin, Kavya",
      entered_in_error_admission_no: "ADM-777",
      staff: { full_name: "Mr Gupta" },
    });
    expect(await readAdmissionEntry(db(taken) as never, R)).toEqual({
      open: null,
      error: { on: "2026-11-10", by: "Mr Gupta", note: "Meant her twin, Kavya", admissionNo: "ADM-777" },
    });
  });

  it("a child moved to another Section, even from a day still to come, or placed twice: nothing to offer, as the database refuses it", async () => {
    // Rohan was admitted on 10 November; on the 12th a move to 6-A from 4 January is recorded.
    const moved = [
      { valid_from: "2026-11-10", valid_to: "2027-01-03" },
      { valid_from: "2027-01-04", valid_to: null },
    ];
    expect(await readAdmissionEntry(db(admission(), moved) as never, R)).toEqual({ open: null, error: null });
    // Placed for next session too: two open places.
    const twice = [
      { valid_from: "2026-11-10", valid_to: null },
      { valid_from: "2027-04-01", valid_to: null },
    ];
    expect(await readAdmissionEntry(db(admission(), twice) as never, R)).toEqual({ open: null, error: null });
    expect(placesHaveHistory([{ valid_from: "2026-11-10", valid_to: "2026-11-30" }])).toBe(true);
    expect(placesHaveHistory([{ valid_from: "2026-11-10", valid_to: null }])).toBe(false);
    expect(placesHaveHistory([])).toBe(false);
  });

  it("a child who left, or an admission the person may not read: nothing to offer", async () => {
    expect(await readAdmissionEntry(db(admission({ left_on: "2026-11-14" })) as never, R)).toEqual({ open: null, error: null });
    expect(await readAdmissionEntry(db(null) as never, R)).toEqual({ open: null, error: null });
  });
});

describe("the records that were taken back, found from their application (#906)", () => {
  const step = (created_at: string, note: string | null, from_status: string | null = "accepted") => ({ created_at, note, from_status });
  const db = () =>
    createMockSupabase({
      responses: {
        "student_admissions.select": {
          data: [
            { student_id: id(6), entered_in_error_at: "2026-11-02T05:00:00.000001+00:00" },
            { student_id: id(7), entered_in_error_at: "2026-11-16T05:00:00.000003+00:00" },
          ],
          error: null,
        },
      },
    });

  it("are the children whose admissions were marked at the very moments the application's history says they were taken back, the newest first", async () => {
    const mock = db();
    const found = await readTakenBackRecords(mock as never, {
      schoolId: id(1),
      steps: [
        step("2026-11-02T05:00:00.000001+00:00", "Admission entered in error: Meant her twin"),
        step("2026-11-09T05:00:00.000002+00:00", null, "under_review"),
        step("2026-11-16T05:00:00.000003+00:00", "Admission entered in error"),
      ],
    });
    expect(found).toEqual([id(7), id(6)]);
    expect(mock.callsFor("student_admissions")).toContainEqual(
      expect.objectContaining({ method: "in", args: ["entered_in_error_at", ["2026-11-02T05:00:00.000001+00:00", "2026-11-16T05:00:00.000003+00:00"]] }),
    );
  });

  it("are not looked for by a note the office typed itself with the same words", async () => {
    const mock = db();
    await expect(
      readTakenBackRecords(mock as never, {
        schoolId: id(1),
        steps: [step("2026-11-20T05:00:00+00:00", "Admission entered in error last week, waiting for documents", "under_review"), step("2026-11-02T05:00:00+00:00", "Declined: no seat", null)],
      }),
    ).resolves.toEqual([]);
    expect(mock.callsFor("student_admissions")).toEqual([]);
  });
});
