import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { staffMeFrom, toSummary, type RequestMessage } from "@/lib/requests/read";
import {
  AARAV,
  IYER,
  KABIR,
  KABIR_AWAY_ON,
  KABIRS_REASON,
  kabirsReasonSchool,
  RAO,
  recipientRow,
  SCHOOL,
  SECTION_3A,
} from "@/lib/test-utils/staff-parent-school";
import { registerFor } from "./register-note";

/**
 * Who is offered "Add note" on a family's reason for an absence, on the
 * conversation's page (./register-note.ts): whoever takes the child's
 * attendance register that day, as may_take_register() says, whomever the
 * reason was sent to (#934). Kabir's family sent theirs to the office; Ms Rao
 * (teacher; the only Class teacher of 3-A) is his mother and reads it as its
 * asker, and Mrs Iyer (office clerk) reads it as the office. The school is
 * lib/test-utils/staff-parent-school.ts.
 */

const said: RequestMessage[] = [
  { id: "m1", side: "asker", authorName: "Meera Rao", authorUserId: "u-rao", body: "Fever", choice: null, drafted: false, line: null, sentAt: "2026-11-10T03:00:00Z" },
];

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(`${KABIR_AWAY_ON}T06:00:00Z`));
});
afterEach(() => vi.useRealTimers());

describe("the attendance register offer on a family's reason for an absence (#934)", () => {
  it("offers Ms Rao, who takes 3-A's attendance register that day, Add note on her own family's reason that went to the office", async () => {
    const db = kabirsReasonSchool("rao");
    const r = toSummary(KABIRS_REASON, recipientRow("r-kabir"), staffMeFrom(RAO, [{ student_id: KABIR, on_parent_side: true }]));
    expect(r.side).toBe("asker");
    const got = await registerFor({ supabase: db as never, schoolId: SCHOOL, staffId: RAO }, r, KABIR, said);
    expect(got).toMatchObject({ offer: { kind: "add_note", note: "Fever (Meera Rao)" }, where: { sectionId: SECTION_3A, studentId: KABIR, day: KABIR_AWAY_ON } });
    expect(db.callsFor("rpc.may_take_register")).toEqual([expect.objectContaining({ args: [{ p_section: SECTION_3A, p_day: KABIR_AWAY_ON }] })]);
  });

  it("offers Mrs Iyer (office clerk), who takes no attendance register, nothing on the same reason, which reached her as the office", async () => {
    const db = kabirsReasonSchool("iyer");
    const r = toSummary(KABIRS_REASON, recipientRow("r-kabir"), staffMeFrom(IYER, [{ student_id: AARAV, on_parent_side: true }]));
    expect(r.side).toBe("recipient");
    expect(await registerFor({ supabase: db as never, schoolId: SCHOOL, staffId: IYER }, r, KABIR, said)).toBeNull();
  });
});
