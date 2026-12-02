// "Before your last day" (L15 of docs/leaving-plan.md, Part 5; check 5): what
// the home page reads for it. Mrs Gupta's last day is Thursday 31 December
// 2026; today is Monday 14 December.

import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";
import type { CalendarDay } from "@/lib/calendar/days";

const { mockCalendars, mockGroups, mockRoster } = vi.hoisted(() => ({ mockCalendars: vi.fn(), mockGroups: vi.fn(), mockRoster: vi.fn() }));
vi.mock("./calendar-reads", () => ({ schoolCalendars: mockCalendars }));
vi.mock("./remarks/read", () => ({
  readRemarkGroups: mockGroups,
  readGroupRoster: mockRoster,
  writesRemarks: (actor: { codes: string[] }) => actor.codes.includes("remarks.write"),
}));

import { readBeforeLastDay } from "./before-last-day-read";

const PTM: CalendarDay = { id: "p6", kind: "ptm", name: "PTM", startsOn: "2026-12-19", endsOn: "2026-12-19", wholeSchool: false, classLevelIds: ["c6"], marksDueOn: null, createdAt: "2026-11-01T00:00:00Z" };
const G6A = { id: "g6a", sessionId: "x", subjectId: "hindi", subject: "Hindi", label: "Hindi, 6-A", classLevelIds: ["c6"], sections: [], place: 1 };
const G8A = { ...G6A, id: "g8a", label: "Hindi, 8-A", classLevelIds: ["c8"] };

function actor(responses: MockResponses, codes = ["remarks.write"]) {
  const supabase = createMockSupabase({ user: { id: "gupta-user" }, responses });
  return { supabase, schoolId: "s1", staffId: "gupta", slug: "ngps", role: "teacher", fullName: "Mrs Gupta", codes } as never;
}

describe("what Mrs Gupta's home page reads for 'Before your last day'", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockCalendars.mockResolvedValue([{ startsOn: "2026-04-01", endsOn: "2027-03-31", calendar: { saturdays: null, classSaturdays: new Map(), days: [PTM] } }]);
    mockGroups.mockResolvedValue([G6A, G8A]);
    mockRoster.mockResolvedValue([{ remarkId: "r1" }, { remarkId: null }, { remarkId: null }]);
  });

  it("for a member of staff with no last day saved, reads nothing more and shows nothing", async () => {
    const a = actor({ "staff.select": { data: { left_on: null }, error: null } });
    expect(await readBeforeLastDay(a, "ngps", "2026-12-14", [])).toBeNull();
    expect(mockCalendars).not.toHaveBeenCalled();
  });

  it("counts her remarks only for 6-A, whose PTM comes before her last day, and lists her notice still collecting answers", async () => {
    const a = actor({
      "staff.select": { data: { left_on: "2026-12-31" }, error: null },
      "rpc.sent_notices": {
        data: [{ notice_id: "n1", title: "Trip to the museum", audience_label: "6-A's parents", sent_at: "2026-12-10T05:00:00Z", due_on: "2026-12-17", asks_reply: true, withdrawn_at: null, reply_count: 4, done_count: 0, recipient_count: 30, no_sign_in_count: 0 }],
        error: null,
      },
    });
    const view = await readBeforeLastDay(a, "ngps", "2026-12-14", []);
    expect(view!.lines.map((l) => [l.key, l.detail])).toEqual([
      ["remarks:g6a", "2 of 3 children still without your remark · PTM on Saturday, 19 December 2026"],
      ["notice-answers:n1", "4 of 30 answered · Due by Thursday, 17 December 2026"],
    ]);
    expect(mockRoster).toHaveBeenCalledTimes(1);
  });

  it("a failed read of her notices throws, rather than telling her nothing more is hers to finish", async () => {
    const a = actor({
      "staff.select": { data: { left_on: "2026-12-31" }, error: null },
      "rpc.sent_notices": { data: null, error: { message: "boom", code: "XX000" } },
    });
    await expect(readBeforeLastDay(a, "ngps", "2026-12-14", [])).rejects.toThrow();
  });
});
