import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

/**
 * The reads behind the re-check of everything dated (./recheck-reads.ts),
 * with Supabase mocked: who is asked about an exam week's "Marks due by"
 * (the admin, the principal, the examination in-charge today, as
 * set_exam_marks_due() allows), the Classes a sender's notice reached, and
 * that the calendar's history is read only for someone a card or a note
 * could be for. Which rows each person reads is
 * the database's, tested in the RLS suite.
 */

const { mockMeetings } = vi.hoisted(() => ({ mockMeetings: vi.fn() }));
vi.mock("./calendar/meeting-reads", () => ({ readStaffMeetings: mockMeetings }));
const { mockGroups } = vi.hoisted(() => ({ mockGroups: vi.fn() }));
vi.mock("./marks/read", () => ({ describeGroups: mockGroups }));

import { readDatedRecheckCards, readNoticeNotes, readReachNotes, readSentDeadlines, setsExamMarksDue } from "./recheck-reads";
import type { MeetingSeries } from "@/lib/my-calendar/meetings";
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
  mockGroups.mockResolvedValue([]);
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

describe("the notices a sender's notes are worked out from", () => {
  const row = (over: Record<string, unknown>) => ({
    id: "n1",
    title: "Science fair consent",
    audience: "school",
    audience_label: "All parents",
    due_on: "2026-11-27",
    sent_at: "2026-11-02T06:00:00Z",
    class_level_ids: null,
    section_id: null,
    teaching_group_id: null,
    student_id: null,
    ...over,
  });

  it("reads only their own notices, not withdrawn, with a deadline from today", async () => {
    const { me, supabase } = actor("teacher", { "notices.select": { data: [] } });
    expect(await readSentDeadlines(me, TODAY)).toEqual([]);
    const chain = supabase.callsFor("notices");
    expect(chain.find((c) => c.method === "or")!.args).toEqual(["sender_user_id.eq.u1,sender_staff_id.eq.s1"]);
    expect(chain.find((c) => c.method === "is")!.args).toEqual(["withdrawn_at", null]);
    expect(chain.find((c) => c.method === "gte")!.args).toEqual(["due_on", TODAY]);
    expect(supabase.callsFor("calendar_days")).toHaveLength(0);
    expect(await readNoticeNotes(me, TODAY, new Date("2026-11-23T05:00:00Z"))).toEqual([]);
    expect(supabase.callsFor("calendar_days")).toHaveLength(0);
  });

  it("finds the Classes each reached: named, its Section's, its group's, its child's today, or the school's as a whole for staff, the teachers of a Class among them, and for a house, club or team", async () => {
    mockGroups.mockResolvedValue([{ id: "g1", classLevelIds: ["c7", "c8"] }]);
    const { me } = actor("teacher", {
      "notices.select": {
        data: [
          row({ id: "school" }),
          row({ id: "staff", audience: "staff_department" }),
          row({ id: "teachers", audience: "staff_classes", class_level_ids: ["c8"] }),
          row({ id: "classes", audience: "classes", class_level_ids: ["c4", "c5"] }),
          row({ id: "section", audience: "section", section_id: "sec-4a" }),
          row({ id: "group", audience: "group", teaching_group_id: "g1" }),
          row({ id: "club", audience: "student_group" }),
          row({ id: "child", audience: "child", student_id: "kid" }),
          row({ id: "gone", audience: "child", student_id: "left" }),
        ],
      },
      "enrollments.select": { data: [{ student_id: "kid", section_id: "sec-6b" }] },
      "sections.select": { data: [{ id: "sec-4a", class_level_id: "c4" }, { id: "sec-6b", class_level_id: "c6" }] },
    });
    const found = await readSentDeadlines(me, TODAY);
    expect(Object.fromEntries(found.map((n) => [n.noticeId, n.classLevelIds]))).toEqual({
      school: null,
      staff: null,
      teachers: null,
      classes: ["c4", "c5"],
      section: ["c4"],
      group: ["c7", "c8"],
      club: null,
      child: ["c6"],
      gone: null,
    });
    expect(found[0]).toEqual({ noticeId: "school", title: "Science fair consent", audienceLabel: "All parents", dueOn: "2026-11-27", sentAt: "2026-11-02T06:00:00Z", classLevelIds: null });
  });
});

describe("the groups an organiser's notes are worked out from (C4)", () => {
  const meeting = (over: Partial<MeetingSeries> = {}): MeetingSeries =>
    ({
      id: "m1",
      title: "Olympiad Maths class",
      startsOn: "2026-11-07",
      startsAt: "16:00",
      minutes: 60,
      weekdays: [6],
      untilOn: "2027-03-27",
      mine: true,
      organiserLeftOn: null,
      changedAt: null,
      cancelledAt: null,
      daysOff: [],
      invited: [{ audience: "group", targets: ["g1"], label: "Parents of Maths Olympiad" }],
      ...over,
    }) as MeetingSeries;

  it("reads nothing for someone whose own meetings invite no group", async () => {
    const { me, supabase } = actor("teacher");
    expect(await readReachNotes(me, [meeting({ mine: false }), meeting({ invited: [] }), meeting({ cancelledAt: "2026-11-21T06:00:00Z" })], TODAY)).toEqual([]);
    expect(supabase.callsFor("teaching_groups")).toHaveLength(0);
  });

  it("reads only the closed groups their own meetings invite, and throws on a failed read", async () => {
    const { me, supabase } = actor("teacher", {
      "teaching_groups.select": { data: [{ id: "g1", name: "Maths Olympiad", closed_on: "2026-11-30", updated_at: "2026-11-20T06:00:00Z" }] },
    });
    expect(await readReachNotes(me, [meeting()], TODAY)).toMatchObject([{ key: "recheck:reach:m1:g1", group: "Maths Olympiad", next: "2026-12-05" }]);
    const chain = supabase.callsFor("teaching_groups");
    expect(chain.find((c) => c.method === "in")!.args).toEqual(["id", ["g1"]]);
    expect(chain.find((c) => c.method === "not")!.args).toEqual(["closed_on", "is", null]);
    await expect(readReachNotes(actor("teacher", { "teaching_groups.select": { error: { code: "XX000", message: "boom" } } }).me, [meeting()], TODAY)).rejects.toThrow();
  });
});
