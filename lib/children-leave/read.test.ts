import { describe, expect, it } from "vitest";
import { createMockSupabase } from "@/lib/test-utils/supabase-mock";
import type { ServerSupabase } from "@/lib/agent/tools/context";
import { readChildLeaves } from "./read";

/**
 * A child's leaves on the child's page for staff (docs/children-leave.md):
 * the newest 40, and beside them every leave still waiting for its reason,
 * so "Give the reason" never drops off behind newer leaves. Who may read
 * them is the database's (migration 20261122060000, the tenant suite).
 */

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SCHOOL = id(1);
const CHILD = id(2);
const USER = id(3);

const row = (n: number, over: Record<string, unknown> = {}) => ({
  id: id(100 + n),
  student_id: CHILD,
  starts_on: `2026-11-${String(n).padStart(2, "0")}`,
  ends_on: `2026-11-${String(n).padStart(2, "0")}`,
  ends_on_was: null,
  reason: "family",
  note: null,
  reason_given_at: null,
  reason_given_source: null,
  reason_given_by_user_id: null,
  reason_given_by_name: null,
  reason_note: null,
  source: "family",
  told_by_user_id: id(4),
  told_by_name: "Sunita Mehta",
  told_at: `2026-11-${String(n).padStart(2, "0")}T02:00:00Z`,
  withdrawn_at: null,
  shortened_at: null,
  taken_back_source: null,
  taken_back_by_user_id: null,
  taken_back_by_name: null,
  ...over,
});

describe("a child's leaves for staff", () => {
  it("keeps an old leave still waiting for its reason beside the newest, once, newest first", async () => {
    const newest = [row(20), row(12, { reason: null })];
    const old = row(3, { reason: null });
    const db = createMockSupabase({
      user: { id: USER },
      responses: {
        // The waiting read asks for leaves with no reason; the other is the newest 40.
        "student_leaves.select": (chain) => (chain.some((c) => c.method === "is") ? { data: [row(12, { reason: null }), old], error: null } : { data: newest, error: null }),
      },
    });
    const read = await readChildLeaves(db as unknown as ServerSupabase, { schoolId: SCHOOL, userId: USER, studentId: CHILD });
    expect(read.error).toBeNull();
    expect(read.data!.map((l) => [l.startsOn, l.reason])).toEqual([
      ["2026-11-20", "family"],
      ["2026-11-12", null],
      ["2026-11-03", null],
    ]);
    // Both reads keep to the school and the child.
    const eqs = db.callsFor("student_leaves").filter((c) => c.method === "eq").map((c) => c.args);
    expect(eqs).toEqual([
      ["school_id", SCHOOL],
      ["student_id", CHILD],
      ["school_id", SCHOOL],
      ["student_id", CHILD],
    ]);
  });

  it("surfaces a failed read as an error, never as no leave", async () => {
    const db = createMockSupabase({
      user: { id: USER },
      responses: { "student_leaves.select": (chain) => (chain.some((c) => c.method === "is") ? { data: null, error: { message: "down" } } : { data: [], error: null }) },
    });
    const read = await readChildLeaves(db as unknown as ServerSupabase, { schoolId: SCHOOL, userId: USER, studentId: CHILD });
    expect(read.data).toBeNull();
    expect(read.error).toEqual({ message: "down" });
  });
});
