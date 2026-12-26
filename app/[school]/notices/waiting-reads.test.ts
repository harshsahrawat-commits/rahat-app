import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase } from "@/lib/test-utils/supabase-mock";
import type { StaffNoticeRow } from "@/lib/notices/staff-items";

/**
 * Which notices wait for a member of staff once they have cleared some, with
 * Supabase mocked. That each person reads only their own clears is the
 * database's rule, tested in the RLS suite (migration 20261027120000).
 */

const { mockNotices } = vi.hoisted(() => ({ mockNotices: vi.fn() }));
vi.mock("./received", () => ({ staffNotices: mockNotices }));

import { readNoticeItems } from "./waiting-reads";

const SCHOOL = "11111111-1111-4111-8111-111111111111";
const row = (over: Partial<StaffNoticeRow>): StaffNoticeRow =>
  ({
    notice_id: "n1",
    audience: "staff",
    audience_label: "All staff",
    sender_name: "Ritu Sharma",
    sent_by_me: false,
    title: "Gate 2 is closed today",
    body: "Please use Gate 1.",
    sent_at: "2026-12-22T04:30:00Z",
    due_on: null,
    lead_days: null,
    level: "urgent",
    withdrawn_at: null,
    for_me: true,
    done_at: null,
    sender_staff_id: "s1",
    reminded_at: null,
    withdrawn_by_name: null,
    ...over,
  }) as StaffNoticeRow;

const actor = (cleared: string[]) => {
  const supabase = createMockSupabase({ user: { id: "u1" }, responses: { "cleared_items.select": { data: cleared.map((item_key) => ({ item_key })) } } });
  return { supabase, schoolId: SCHOOL };
};
const titles = async (cleared: string[]) => (await readNoticeItems(actor(cleared) as never, "sunrise")).map((i) => i.what);

beforeEach(() => {
  vi.clearAllMocks();
  mockNotices.mockResolvedValue([row({}), row({ notice_id: "n2", title: "Submit the marks", due_on: "2026-12-28", level: "waiting" })]);
});

describe("the notices waiting for a member of staff", () => {
  it("keeps Gate 2 is closed today until she clears it, and then only the one with a deadline waits", async () => {
    expect(await titles([])).toEqual(["Gate 2 is closed today", "Submit the marks"]);
    expect(await titles(["notice:n1"])).toEqual(["Submit the marks"]);
  });

  it("never lets a clear take a notice with a deadline, which waits for Done: only undated ones are asked about", async () => {
    const who = actor([]);
    await readNoticeItems(who as never, "sunrise");
    const asked = who.supabase.callsFor("cleared_items");
    expect(asked).toContainEqual(expect.objectContaining({ method: "in", args: ["item_key", ["notice:n1"]] }));
    expect(asked).toContainEqual(expect.objectContaining({ method: "eq", args: ["school_id", SCHOOL] }));
  });

  it("asks nothing about clears when nothing without a deadline waits", async () => {
    mockNotices.mockResolvedValue([row({ due_on: "2026-12-28" })]);
    const who = actor([]);
    expect(await readNoticeItems(who as never, "sunrise")).toHaveLength(1);
    expect(who.supabase.callsFor("cleared_items")).toHaveLength(0);
  });
});
