import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

/**
 * The reads behind the re-check of everything dated (./recheck-reads.ts),
 * with Supabase mocked: who is asked about an exam week's "Marks due by"
 * (the admin, the principal, the examination in-charge today, as
 * set_exam_marks_due() allows), and that the calendar's history is read
 * only for someone a card could be for. Which rows each person reads is
 * the database's, tested in the RLS suite.
 */

const { mockMeetings } = vi.hoisted(() => ({ mockMeetings: vi.fn() }));
vi.mock("./calendar/meeting-reads", () => ({ readStaffMeetings: mockMeetings }));
vi.mock("./marks/read", () => ({ describeGroups: vi.fn(async () => []) }));

import { readDatedRecheckCards, setsExamMarksDue } from "./recheck-reads";
import type { StaffActor } from "@/lib/school/staff-actor";

const SCHOOL = "11111111-1111-4111-8111-111111111111";
const TODAY = "2026-11-23";

function actor(role: string, responses: MockResponses = {}) {
  const supabase = createMockSupabase({ user: { id: "u1" }, responses });
  const me = { supabase, schoolId: SCHOOL, slug: "sunrise", staffId: "s1", userId: "u1", role, fullName: null, codes: [] } as unknown as StaffActor;
  return { me, supabase };
}

beforeEach(() => {
  vi.clearAllMocks();
  mockMeetings.mockResolvedValue([]);
});

describe("who is asked about an exam week's Marks due by", () => {
  it("asks the admin and the principal without reading anything", async () => {
    for (const role of ["admin", "principal"]) {
      const { me, supabase } = actor(role);
      expect(await setsExamMarksDue(me, TODAY)).toBe(true);
      expect(supabase.callsFor("responsibility_assignments")).toHaveLength(0);
    }
  });

  it("asks anyone else only while they are the examination in-charge today", async () => {
    const { me, supabase } = actor("teacher", { "responsibility_assignments.select": { data: [{ id: "r1" }] } });
    expect(await setsExamMarksDue(me, TODAY)).toBe(true);
    const chain = supabase.callsFor("responsibility_assignments");
    expect(chain.filter((c) => c.method === "eq").map((c) => c.args)).toEqual([
      ["school_id", SCHOOL],
      ["staff_id", "s1"],
      ["code", "examination_in_charge"],
    ]);
    expect(chain.find((c) => c.method === "lte")!.args).toEqual(["valid_from", TODAY]);
    expect(chain.find((c) => c.method === "or")!.args).toEqual([`valid_to.is.null,valid_to.gte.${TODAY}`]);
    expect(await setsExamMarksDue(actor("teacher", { "responsibility_assignments.select": { data: [] } }).me, TODAY)).toBe(false);
  });

  it("throws on a failed read rather than leaving the card out", async () => {
    const { me } = actor("teacher", { "responsibility_assignments.select": { error: { code: "XX000", message: "lost the connection" } } });
    await expect(setsExamMarksDue(me, TODAY)).rejects.toThrow();
  });
});

describe("the cards worked out for a person", () => {
  it("reads no calendar history for someone with no meeting, no test and no exam week to set", async () => {
    const { me, supabase } = actor("teacher", { "rpc.groups_i_mark": { data: [] }, "responsibility_assignments.select": { data: [] } });
    expect(await readDatedRecheckCards(me, TODAY, [], new Date("2026-11-23T05:00:00Z"))).toEqual({ meetings: [], tests: [], exams: [] });
    expect(supabase.callsFor("calendar_days")).toHaveLength(0);
  });

  it("reads the history for the principal, and finds no exam card on an empty calendar", async () => {
    const { me, supabase } = actor("principal", { "rpc.groups_i_mark": { data: [] }, "calendar_days.select": { data: [] }, "calendar_weeks.select": { data: [] }, "academic_sessions.select": { data: [] } });
    expect(await readDatedRecheckCards(me, TODAY, [], new Date("2026-11-23T05:00:00Z"))).toEqual({ meetings: [], tests: [], exams: [] });
    expect(supabase.callsFor("calendar_days").find((c) => c.method === "in")!.args).toEqual(["kind", ["closed", "open", "exam"]]);
  });
});
