// "Before your last day" (L15 of docs/leaving-plan.md, Part 5; check 5): what
// the home page reads for it. Mrs Gupta's last day is Thursday 31 December
// 2026; today is Monday 14 December.

import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";
import type { CalendarDay } from "@/lib/calendar/days";

const { mockCalendars, mockGroups, mockRoster, mockSections, mockSectionRoster } = vi.hoisted(() => ({
  mockCalendars: vi.fn(),
  mockGroups: vi.fn(),
  mockRoster: vi.fn(),
  mockSections: vi.fn(),
  mockSectionRoster: vi.fn(),
}));
vi.mock("./calendar-reads", () => ({ schoolCalendars: mockCalendars }));
vi.mock("./remarks/read", () => ({
  readRemarkGroups: mockGroups,
  readGroupRoster: mockRoster,
  readSectionRoster: mockSectionRoster,
  writesRemarks: (actor: { codes: string[] }) => actor.codes.includes("remarks.write"),
}));
vi.mock("./your-class/read", () => ({ readMyClassSections: mockSections }));
// The handover reader also reads what a class part holds, which links stored files with the server-only admin client; unused here.
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({}) }));

import { readBeforeLastDay } from "./before-last-day-read";

const PTM: CalendarDay = { id: "p6", kind: "ptm", name: "PTM", startsOn: "2026-12-19", endsOn: "2026-12-19", wholeSchool: false, classLevelIds: ["c6"], marksDueOn: null, createdAt: "2026-11-01T00:00:00Z" };
const PTM8: CalendarDay = { ...PTM, id: "p8", startsOn: "2027-01-09", endsOn: "2027-01-09", classLevelIds: ["c8"] };
const G6A = { id: "g6a", sessionId: "x", subjectId: "hindi", subject: "Hindi", label: "Hindi, 6-A", classLevelIds: ["c6"], sections: [], place: 1 };
const G8A = { ...G6A, id: "g8a", label: "Hindi, 8-A", classLevelIds: ["c8"] };

function actor(responses: MockResponses, codes = ["remarks.write"]) {
  const supabase = createMockSupabase({ user: { id: "gupta-user" }, responses });
  return { supabase, schoolId: "s1", staffId: "gupta", slug: "ngps", role: "teacher", fullName: "Mrs Gupta", codes } as never;
}

describe("what Mrs Gupta's home page reads for 'Before your last day'", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockCalendars.mockResolvedValue([{ startsOn: "2026-04-01", endsOn: "2027-03-31", calendar: { saturdays: null, classSaturdays: new Map(), days: [PTM, PTM8] } }]);
    mockGroups.mockResolvedValue([G6A, G8A]);
    mockRoster.mockResolvedValue([{ remarkId: "r1" }, { remarkId: null }, { remarkId: null }]);
    mockSections.mockResolvedValue([]);
  });

  it("for a member of staff with no last day saved, reads nothing more and shows nothing", async () => {
    const a = actor({ "staff.select": { data: { left_on: null }, error: null } });
    expect(await readBeforeLastDay(a, "ngps", "2026-12-14", [])).toBeNull();
    expect(mockCalendars).not.toHaveBeenCalled();
  });

  it("counts her remarks for 6-A and for 8-A, whose PTM comes after her last day, and lists her notice still collecting answers", async () => {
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
      ["remarks:g8a", "2 of 3 children still without your remark · PTM on Saturday, 9 January 2027"],
      ["notice-answers:n1", "4 of 30 answered · Due by Thursday, 17 December 2026"],
    ]);
    expect(mockRoster).toHaveBeenCalledTimes(2);
  });

  it("as Class teacher of 6-B, whose Class 6 has its PTM before her last day, counts the 6-B children without her own remark, and 8-C's too, whose PTM comes after her last day", async () => {
    mockSections.mockResolvedValue([
      { id: "s6b", label: "6-B" },
      { id: "s8c", label: "8-C" },
    ]);
    mockSectionRoster.mockResolvedValue({ rows: [{ remarkId: null }, { remarkId: null }, { remarkId: "r9" }, { remarkId: null }], open: 1, openChildren: 1 });
    const a = actor({
      "staff.select": { data: { left_on: "2026-12-31" }, error: null },
      "sections.select": { data: [{ id: "s6b", class_level_id: "c6" }, { id: "s8c", class_level_id: "c8" }], error: null },
      "rpc.sent_notices": { data: [], error: null },
    });
    const view = await readBeforeLastDay(a, "ngps", "2026-12-14", []);
    expect(view!.lines.map((l) => [l.key, l.what, l.detail, l.href])).toEqual([
      ["remarks:g6a", "Write your remarks for Hindi, 6-A", "2 of 3 children still without your remark · PTM on Saturday, 19 December 2026", "/ngps/remarks/groups/g6a"],
      ["remarks:g8a", "Write your remarks for Hindi, 8-A", "2 of 3 children still without your remark · PTM on Saturday, 9 January 2027", "/ngps/remarks/groups/g8a"],
      ["remarks:s6b", "Write your remarks for 6-B, your Class", "3 of 4 children still without your remark · PTM on Saturday, 19 December 2026", "/ngps/remarks/sections/s6b"],
      ["remarks:s8c", "Write your remarks for 8-C, your Class", "3 of 4 children still without your remark · PTM on Saturday, 9 January 2027", "/ngps/remarks/sections/s8c"],
    ]);
    expect(mockSectionRoster).toHaveBeenCalledTimes(2);
  });

  it("on Saturday 19 December, once 6-A's meeting remarks have been shared, no longer asks for 6-A's remarks, and counts only the child whose remark of hers was not shared that day", async () => {
    mockGroups.mockResolvedValue([G6A]);
    mockRoster.mockResolvedValue([
      { studentId: "aarav", remarkId: null },
      { studentId: "riya", remarkId: null },
      { studentId: "kabir", remarkId: null },
    ]);
    const shared = (ids: string[]) =>
      actor({
        "staff.select": { data: { left_on: "2026-12-31" }, error: null },
        "remarks.select": { data: ids.map((id) => ({ student_id: id })), error: null },
        "rpc.sent_notices": { data: [], error: null },
      });
    const allShared = await readBeforeLastDay(shared(["aarav", "riya", "kabir"]), "ngps", "2026-12-19", []);
    expect(allShared!.lines.some((l) => l.key === "remarks:g6a")).toBe(false);
    const twoShared = await readBeforeLastDay(shared(["aarav", "riya"]), "ngps", "2026-12-19", []);
    expect(twoShared!.lines.find((l) => l.key === "remarks:g6a")!.detail).toBe("1 of 3 children still without your remark · PTM on Saturday, 19 December 2026");
  });

  it("reads where Rahat sends each of her working files, with each passage going to another part's holder, and offers no Change or Drop even when she is an admin (F-068, check 8)", async () => {
    const a = actor({
      "staff.select": { data: { left_on: "2026-12-31" }, error: null },
      "rpc.sent_notices": { data: [], error: null },
      "rpc.file_sort_for": {
        data: [
          {
            document_id: "d1",
            title: "Hindi plan, 6-B",
            kind: "document",
            part: "group",
            ref: "g6b",
            label: "Hindi, 6-B",
            holder_id: "iyer",
            holder_name: "Mrs Iyer",
            reason: "A Hindi plan for 6-B.",
            by: "rahat",
            unsure: null,
            sorted_at: "2026-12-12T05:00:00Z",
            pieces: [{ id: "p1", part: "class_teacher", ref: "s6b", label: "Class teacher of 6-B", holder_name: "Ms Kapoor", passage: "Aarav keeps his inhaler in his bag.", reason: "Health.", dropped: false }],
            // A leaving admin's own rows say Change works (#1371); her own list still offers neither Change nor Drop.
            can_change: true,
            passed: false,
          },
        ],
        error: null,
      },
    });
    const view = await readBeforeLastDay(a, "ngps", "2026-12-14", []);
    expect(view!.files.files.map((f) => [f.title, f.where, f.why, f.pieces.map((p) => p.to), f.canChange, f.canDrop])).toEqual([
      ["Hindi plan, 6-B", "Rahat: Hindi, 6-B (Mrs Iyer)", "A Hindi plan for 6-B.", ["Class teacher of 6-B (Ms Kapoor)"], false, false],
    ]);
    expect(view!.files.parts).toEqual([]);
  });

  it("a failed read of where her working files go throws, rather than showing her none", async () => {
    const a = actor({
      "staff.select": { data: { left_on: "2026-12-31" }, error: null },
      "rpc.sent_notices": { data: [], error: null },
      "rpc.file_sort_for": { data: null, error: { message: "boom", code: "XX000" } },
    });
    await expect(readBeforeLastDay(a, "ngps", "2026-12-14", [])).rejects.toThrow();
  });

  it("a failed read of her notices throws, rather than telling her nothing more is hers to finish", async () => {
    const a = actor({
      "staff.select": { data: { left_on: "2026-12-31" }, error: null },
      "rpc.sent_notices": { data: null, error: { message: "boom", code: "XX000" } },
    });
    await expect(readBeforeLastDay(a, "ngps", "2026-12-14", [])).rejects.toThrow();
  });
});
