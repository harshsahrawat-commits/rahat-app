import { describe, expect, it, vi } from "vitest";
import { AARAV, IYER, IYER_LATE, iyerSchool, lateRow, SCHOOL } from "@/lib/test-utils/staff-parent-school";

/**
 * Waiting for you, the bell and late work (./requests-reads.ts) for a member
 * of staff whose own child is at the school (#934): Mrs Iyer, an office clerk
 * and Aarav's mother, wrote to the office from her parent side. Her question
 * waits for her there, so her staff side never shows it as one to answer, as
 * the office's reply waiting for her, or as late work of hers. Her school is
 * lib/test-utils/staff-parent-school.ts; the signed-in person is mocked.
 */

const { mockActor } = vi.hoisted(() => ({ mockActor: vi.fn() }));
vi.mock("@/lib/school/staff-actor", () => ({ staffForPage: mockActor }));

import { staffLateWork, staffRequestNews } from "./requests-reads";

function signIn(children: string[] = [AARAV], late: readonly unknown[] = IYER_LATE) {
  const supabase = iyerSchool(children, late);
  mockActor.mockResolvedValue({ supabase, schoolId: SCHOOL, slug: "dev", staffId: IYER, userId: "u-iyer", role: "office", fullName: "Lata Iyer", codes: [] });
}

describe("an office clerk whose own family wrote to the office (#934)", () => {
  it("shows Mrs Iyer, office clerk and Aarav's mother, Riya's family's question under Waiting for you and in the bell, and never her own", async () => {
    signIn();
    const news = await staffRequestNews("dev");
    expect(news?.waiting.map((w) => w.requestId)).toEqual(["r-riya"]);
    expect(news?.information.map((i) => i.requestId)).toEqual([]);
  });

  it("leaves her own family's late question out of her late work, and keeps Riya's family's", async () => {
    signIn();
    expect((await staffLateWork("dev"))?.map((r) => r.request_id)).toEqual(["r-riya"]);
  });

  it("keeps in her late work a late item she cannot open, one that moved up the line to her, beside Riya's family's", async () => {
    // A late question the office's head never answered climbs to whoever is above: its conversation is not one she
    // reads, and it is never her own family's, so it stays (late_work_i_see(), migration 20261128100000).
    signIn([AARAV], [...IYER_LATE, { ...lateRow("r-payslip", "Payslip question", "Arun Mehta"), reached_as: "head", holder_name: "Arun Mehta", department_name: "Finance" }]);
    expect((await staffLateWork("dev"))?.map((r) => r.request_id)).toEqual(["r-riya", "r-payslip"]);
  });

  it("shows another clerk, who is not Aarav's parent, both bus passes waiting and late, as before", async () => {
    signIn([]);
    expect((await staffRequestNews("dev"))?.waiting.map((w) => w.requestId).sort()).toEqual(["r-own", "r-riya"]);
    expect((await staffLateWork("dev"))?.map((r) => r.request_id)).toEqual(["r-own", "r-riya"]);
  });
});
