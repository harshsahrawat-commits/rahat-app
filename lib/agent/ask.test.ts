import { describe, expect, it, vi } from "vitest";
import { createMockSupabase } from "@/lib/test-utils/supabase-mock";

// The real records are written with the service role; nothing here writes.
vi.mock("./records", () => ({ supabaseRecords: () => ({}) }));

import { parentAsker } from "./ask";

const SCHOOL = "aaaaaaaa-0000-4000-8000-000000000001";

function session(open: { data: unknown; error: unknown }) {
  const supabase = createMockSupabase({ user: { id: "u-neha" }, responses: { "rpc.memory_side_open": open } });
  return { supabase, user: { id: "u-neha" }, via: "cookie" } as never;
}

describe("a parent asking Rahat", () => {
  it("asks on the parent side, as the parent, at a school where they have a confirmed child, with no tools yet", async () => {
    const s = session({ data: true, error: null });
    const found = await parentAsker(s, SCHOOL);
    expect(found.ok).toBe(true);
    if (!found.ok) return;
    expect(found.asker).toEqual({ userId: "u-neha", schoolId: SCHOOL, side: "parent", staffId: null });
    expect(found.tools).toEqual([]);
    expect(found.deps.pages).toBeUndefined();
    expect((s as { supabase: ReturnType<typeof createMockSupabase> }).supabase.callsFor("rpc.memory_side_open")[0].args).toEqual([
      { s: SCHOOL, p_side: "parent" },
    ]);
  });

  it("refuses a school where they have no confirmed child, and says try again when the check fails", async () => {
    expect(await parentAsker(session({ data: false, error: null }), SCHOOL)).toEqual({ ok: false, refusal: "not_parent" });
    expect(await parentAsker(session({ data: null, error: { message: "down" } }), SCHOOL)).toEqual({ ok: false, refusal: "try_again" });
  });
});
