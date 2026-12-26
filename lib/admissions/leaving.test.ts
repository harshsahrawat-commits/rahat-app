import { describe, expect, it } from "vitest";
import {
  cleanLeavingReason,
  LEAVING_REASON_MAX,
  leavingProblem,
  looksLikeTransferCertificate,
  readLeaverSigners,
  readLeaving,
  recordedLeaving,
  transferCertificateFormats,
  transferCertificateSigners,
} from "./leaving";
import type { SchoolFormat } from "@/lib/documents/layouts";
import { createMockSupabase } from "@/lib/test-utils/supabase-mock";
import { TC_TITLE_CASES } from "@/lib/test-utils/tc-title-cases";

/**
 * A child leaving the school (the signing tail, S3): the last day and the
 * reason checked before anything is sent, which of the school's documents
 * a transfer certificate is made from, and who it starts with as signers.
 * withdraw_student() and the table rules are the database's, proven in the
 * tenant-isolation suite.
 */

const TODAY = "2026-11-11";
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SCHOOL = id(1);
const CHILD = id(2);

describe("the last day and the reason", () => {
  it("tidies the reason to one line and keeps it to 200 characters", () => {
    expect(cleanLeavingReason("  Family moving\n to  Pune ")).toBe("Family moving to Pune");
    expect(cleanLeavingReason("   ")).toBeNull();
    expect(cleanLeavingReason(42)).toBeNull();
    expect(cleanLeavingReason("x".repeat(LEAVING_REASON_MAX))).toHaveLength(LEAVING_REASON_MAX);
    expect(cleanLeavingReason("x".repeat(LEAVING_REASON_MAX + 1))).toBeNull();
  });

  it("counts a reason in Hindi with an emoji as the database counts it, so the family's reason Aarav's mother sent is one Record leaving keeps", () => {
    // 100 times "न😀" is 200 characters to char_length, 300 to JavaScript's length.
    expect(cleanLeavingReason("न😀".repeat(100))).toBe("न😀".repeat(100));
    expect(cleanLeavingReason("न😀".repeat(101))).toBeNull();
  });

  it("asks for a real day, no more than two months ahead, and a reason", () => {
    expect(leavingProblem({ lastDay: "2026-11-14", reason: "Family moving to Pune" }, TODAY)).toBeNull();
    // A day already past is fine: the office often records it afterwards.
    expect(leavingProblem({ lastDay: "2026-06-30", reason: "Moved abroad" }, TODAY)).toBeNull();
    expect(leavingProblem({ lastDay: "2026-02-30", reason: "x" }, TODAY)).toBe("day");
    expect(leavingProblem({ lastDay: "", reason: "x" }, TODAY)).toBe("day");
    expect(leavingProblem({ lastDay: "2027-01-10", reason: "x" }, TODAY)).toBeNull();
    expect(leavingProblem({ lastDay: "2027-01-11", reason: "x" }, TODAY)).toBe("ahead");
    expect(leavingProblem({ lastDay: "2026-11-14", reason: " " }, TODAY)).toBe("reason");
  });
});

describe("which of the school's documents is its transfer certificate", () => {
  it("knows a transfer certificate by its name, however the school writes it", () => {
    for (const { name, tc } of TC_TITLE_CASES) {
      expect(looksLikeTransferCertificate(name), name).toBe(tc);
    }
  });

  it("offers the school's certificates about a child, transfer certificates first", () => {
    const f = (n: number, name: string, kind: SchoolFormat["kind"], child = true): SchoolFormat => ({ id: id(n), kind, name, needs: { child, term: false } });
    const formats = [
      f(10, "Bonafide certificate", "certificate"),
      f(11, "Transfer certificate", "certificate"),
      f(12, "Trip consent", "form"),
      f(13, "Fee circular", "circular", false),
      f(14, "School-wide certificate", "certificate", false),
    ];
    expect(transferCertificateFormats(formats).map((x) => x.name)).toEqual(["Transfer certificate", "Bonafide certificate"]);
  });
});

describe("who signs a leaver's transfer certificate", () => {
  const staff = [{ userId: "ct" }, { userId: "clerk" }, { userId: "principal" }, { userId: "admin" }];

  it("the principal issuing it: the Class teacher, the clerk who prepared it, then the principal's own signature", () => {
    expect(transferCertificateSigners({ me: "principal", iAmPrincipal: true, classTeacher: "ct", preparedBy: "clerk", principal: "principal", staff })).toEqual({
      rows: [
        { userId: "ct", role: "Class teacher" },
        { userId: "clerk", role: "Checked by" },
      ],
      completes: "issuer_signs",
      myRole: "Principal",
    });
  });

  it("the admin issuing it: the principal signs third and the admin's tap completes it", () => {
    expect(transferCertificateSigners({ me: "admin", iAmPrincipal: false, classTeacher: "ct", preparedBy: "clerk", principal: "principal", staff })).toEqual({
      rows: [
        { userId: "ct", role: "Class teacher" },
        { userId: "clerk", role: "Checked by" },
        { userId: "principal", role: "Principal" },
      ],
      completes: "issuer_taps",
      myRole: "",
    });
  });

  it("leaves a place to choose for someone who can't be asked, and never asks anyone twice", () => {
    // The principal prepared it themselves, and the Class teacher has left the school.
    const mine = transferCertificateSigners({ me: "principal", iAmPrincipal: true, classTeacher: "gone", preparedBy: "principal", principal: "principal", staff });
    expect(mine.rows).toEqual([
      { userId: "", role: "Class teacher" },
      { userId: "", role: "Checked by" },
    ]);
    // The Class teacher prepared it: they sign once, as Class teacher.
    const theirs = transferCertificateSigners({ me: "principal", iAmPrincipal: true, classTeacher: "ct", preparedBy: "ct", principal: "principal", staff });
    expect(theirs.rows.map((x) => x.userId)).toEqual(["ct", ""]);
  });
});

describe("the leaving the office recorded, as a transfer certificate prints it (#749)", () => {
  const row = (admitted_on: string, left_on: string | null, leaving_reason: string | null, inError = false) => ({
    admitted_on,
    left_on,
    leaving_reason,
    entered_in_error_at: inError ? "2026-09-21T10:00:00+05:30" : null,
  });

  it("gives Zoya's last day, 20 September 2026, and her reason once the office has recorded her leaving", () => {
    expect(recordedLeaving([row("2019-04-01", "2026-09-20", "Family moving to Pune")])).toEqual({ leftOn: "2026-09-20", reason: "Family moving to Pune" });
  });

  it("gives nothing while the child holds an open admission: never left, or admitted again after leaving", () => {
    expect(recordedLeaving([row("2019-04-01", null, null)])).toBeNull();
    expect(recordedLeaving([row("2019-04-01", "2024-03-31", "Moved to Delhi"), row("2025-04-01", null, null)])).toBeNull();
    // Someone who may not read the child's admissions reads none.
    expect(recordedLeaving([])).toBeNull();
  });

  it("never counts a leaving entered in error, and takes the newest real one when a child left twice", () => {
    // Aarav's leaving was a mistake, taken back; he is at the school on his real admission.
    expect(recordedLeaving([row("2019-04-01", null, null), row("2026-09-01", "2026-09-02", "Entered in error", true)])).toBeNull();
    // Only a mistaken admission, taken back: the child never left.
    expect(recordedLeaving([row("2026-09-01", "2026-09-02", "Entered in error", true)])).toBeNull();
    // Riya left in 2024, came back, and left again on 20 September 2026; a later mistaken record does not move her day.
    expect(
      recordedLeaving([
        row("2019-04-01", "2024-03-31", "Moved to Delhi"),
        row("2025-04-01", "2026-09-20", "Family moving to Pune"),
        row("2026-10-01", "2026-10-02", "Entered in error", true),
      ]),
    ).toEqual({ leftOn: "2026-09-20", reason: "Family moving to Pune" });
  });
});

describe("reading a child's leaving", () => {
  it("answers whether the child is admitted, and when and why they left", async () => {
    const admitted = createMockSupabase({ user: { id: "u" }, responses: { "student_admissions.select": { data: { left_on: null, leaving_reason: null }, error: null } } });
    expect(await readLeaving(admitted as never, { schoolId: SCHOOL, studentId: CHILD })).toEqual({ admitted: true, leftOn: null, reason: null });
    const left = createMockSupabase({
      user: { id: "u" },
      responses: { "student_admissions.select": { data: { left_on: "2026-11-14", leaving_reason: "Family moving to Pune" }, error: null } },
    });
    expect(await readLeaving(left as never, { schoolId: SCHOOL, studentId: CHILD })).toEqual({ admitted: false, leftOn: "2026-11-14", reason: "Family moving to Pune" });
    // Someone who may not read the child's admission gets nothing.
    const none = createMockSupabase({ user: { id: "u" }, responses: {} });
    expect(await readLeaving(none as never, { schoolId: SCHOOL, studentId: CHILD })).toBeNull();
  });

  it("finds the Class teacher of the child's last Section on their last day, and the principal", async () => {
    const db = createMockSupabase({
      user: { id: "u" },
      responses: {
        "student_admissions.select": { data: { left_on: "2026-11-14", leaving_reason: "Moved" }, error: null },
        "enrollments.select": { data: { section_id: id(30) }, error: null },
        "staff.select": { data: [{ user_id: "principal" }], error: null },
        "responsibility_assignments.select": { data: [{ valid_from: "2026-04-01", staff: { user_id: "ct" } }], error: null },
      },
    });
    expect(await readLeaverSigners(db as never, { schoolId: SCHOOL, studentId: CHILD })).toEqual({ leftOn: "2026-11-14", classTeacher: "ct", principal: "principal" });
    const assignment = db.callsFor("responsibility_assignments");
    expect(assignment).toContainEqual(expect.objectContaining({ method: "eq", args: ["section_id", id(30)] }));
    expect(assignment).toContainEqual(expect.objectContaining({ method: "or", args: ["valid_to.is.null,valid_to.gte.2026-11-14"] }));
  });

  it("asks nothing more about a child who has not left", async () => {
    const db = createMockSupabase({ user: { id: "u" }, responses: { "student_admissions.select": { data: { left_on: null, leaving_reason: null }, error: null } } });
    expect(await readLeaverSigners(db as never, { schoolId: SCHOOL, studentId: CHILD })).toBeNull();
    expect(db.callsFor("enrollments")).toEqual([]);
  });
});
