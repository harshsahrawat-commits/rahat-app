import { describe, expect, it } from "vitest";
import type { StaffActor } from "@/lib/school/staff-actor";
import { createMockSupabase } from "@/lib/test-utils/supabase-mock";
import { readMeetingFormFacts } from "./meeting-reads";

/**
 * readMeetingFormFacts() with Supabase mocked: whether the New meeting or
 * class form offers "Child's parents", from what meeting_audiences() answers.
 */

const SCHOOL = "00000000-0000-4000-8000-000000000001";
const CHESS = "00000000-0000-4000-8000-0000000000c1";

const facts = (rows: { audience: string; target_id: string | null; label: string; sort_order: number }[], codes: string[] = ["notices.send"]) =>
  readMeetingFormFacts({
    supabase: createMockSupabase({ responses: { "rpc.meeting_audiences": { data: rows }, "staff.select": { data: [] } } }),
    schoolId: SCHOOL,
    staffId: "s-sharma",
    codes,
  } as unknown as StaffActor);

const CHILD = { audience: "child", target_id: null, label: "One child's parents", sort_order: 0 };

describe("one child's parents, on the New meeting or class form", () => {
  it("is offered to Mrs Sharma when the database names a child within her reach and no group of hers", async () => {
    expect(await facts([CHILD])).toEqual({ groups: [], findsChild: true, colleagues: [] });
  });

  it("is offered to whoever may invite a whole group, as before", async () => {
    const group = { audience: "group", target_id: "00000000-0000-4000-8000-0000000000e3", label: "English, 3-A", sort_order: 1 };
    expect((await facts([group])).findsChild).toBe(true);
  });

  it("is not offered to someone who may invite staff alone, to Sunita in charge of the Chess Club alone, or to someone who may not send notices to parents", async () => {
    expect((await facts([{ audience: "staff", target_id: null, label: "All staff", sort_order: 0 }])).findsChild).toBe(false);
    expect((await facts([{ audience: "student_group", target_id: CHESS, label: "Chess Club", sort_order: 0 }])).findsChild).toBe(false);
    expect((await facts([CHILD], [])).findsChild).toBe(false);
  });
});
