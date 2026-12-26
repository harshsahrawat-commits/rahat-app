import { describe, expect, it, vi } from "vitest";
import { AARAV, IYER, IYER_LATE, iyerSchool, KABIR, lateRow, RAO, requestRow, RIYA, SCHOOL } from "@/lib/test-utils/staff-parent-school";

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

function signIn(children: Parameters<typeof iyerSchool>[0] = [AARAV], late: readonly unknown[] = IYER_LATE) {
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

  it("with Aarav, her only child here, taken off the record: her question is on her own lists, never one to answer, and never her late work (#1593)", async () => {
    signIn([{ offRecord: AARAV }]);
    const news = await staffRequestNews("dev");
    expect(news?.waiting.map((w) => w.requestId).sort()).toEqual(["r-answered", "r-riya"]);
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

describe("a Class teacher whose own family wrote to her by name (#934)", () => {
  it("never tells Ms Rao in her bell the Done she pressed herself on Kabir's father's correction, and tells her he took back another", async () => {
    // Ms Rao (teacher; Class teacher of 3-A) is Kabir's mother: she reads her family's notes as their asker, so her
    // Done and the father's Take back are both the asking side's; who pressed it is requests.closed_by.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-10T06:00:00Z"));
    try {
      const fromVikram = (id: string, over: Record<string, unknown>) =>
        requestRow(id, { asker_name: "Vikram Rao", asker_student_id: KABIR, about_student_id: KABIR, needed_by: "2026-11-12", closed_side: "asker", closed_at: "2026-11-10T05:00:00Z", ...over });
      const toRao = { staffId: RAO, name: "Meera Rao" };
      const closed = [
        { request: fromVikram("r-done", { state: "done", closed_by: "u-rao", about_on: "2026-11-08", title: "Kabir was at school on 8 November" }), to: toRao },
        { request: fromVikram("r-back", { state: "withdrawn", closed_by: "u-vikram", about_on: "2026-11-09", title: "Kabir was at school on 9 November" }), to: toRao },
      ];
      mockActor.mockResolvedValue({ supabase: iyerSchool([KABIR], [], closed), schoolId: SCHOOL, slug: "dev", staffId: RAO, userId: "u-rao", role: "teacher", fullName: "Meera Rao", codes: [] });
      const news = await staffRequestNews("dev");
      expect(news?.information.map((i) => [i.requestId, i.what])).toEqual([["r-back", "Vikram Rao took it back: Kabir was at school on 9 November"]]);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("a parent's \"was at school\" that reached the office (#953)", () => {
  it("waits under the admin's Waiting for you after a clerk has opened it, since only the admin can mark him present", async () => {
    const correction = requestRow("r-present", { asker_name: "Sunita Mehta", asker_student_id: RIYA, about_student_id: RIYA, about_on: "2026-11-08", needed_by: "2026-11-15", title: "Riya was present on 8 November" });
    mockActor.mockResolvedValue({ supabase: iyerSchool([], [], [], [correction]), schoolId: SCHOOL, slug: "dev", staffId: IYER, userId: "u-iyer", role: "admin", fullName: "Lata Iyer", codes: [] });
    expect((await staffRequestNews("dev"))?.waiting.map((w) => w.requestId)).toContain("r-present");
  });
});
