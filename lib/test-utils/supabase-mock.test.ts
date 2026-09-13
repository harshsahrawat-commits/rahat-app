import { describe, it, expect } from "vitest";
import { createMockSupabase } from "./supabase-mock";

describe("createMockSupabase", () => {
  it("returns null user by default", async () => {
    const supabase = createMockSupabase();
    const { data } = await supabase.auth.getUser();
    expect(data.user).toBeNull();
  });

  it("returns the configured user", async () => {
    const supabase = createMockSupabase({ user: { id: "teacher-1" } });
    const { data } = await supabase.auth.getUser();
    expect(data.user).toEqual({ id: "teacher-1" });
  });

  it("resolves an unconfigured chain to { data: null, error: null }", async () => {
    const supabase = createMockSupabase();
    const builder = supabase.from("students") as PromiseLike<{
      data: unknown;
      error: unknown;
    }>;
    const result = await builder;
    expect(result).toEqual({ data: null, error: null });
  });

  it("resolves a configured insert with the configured response", async () => {
    const supabase = createMockSupabase({
      responses: {
        "students.insert": { data: { id: "new-id" }, error: null },
      },
    });
    const result = await (
      supabase.from("students") as {
        insert: (v: unknown) => PromiseLike<{ data: unknown; error: unknown }>;
      }
    ).insert({ full_name: "x" });
    expect(result).toEqual({ data: { id: "new-id" }, error: null });
  });

  it("records every method call in order with arguments", async () => {
    const supabase = createMockSupabase({ user: { id: "t1" } });

    type Builder = {
      select: (...a: unknown[]) => Builder;
      eq: (...a: unknown[]) => Builder;
      is: (...a: unknown[]) => PromiseLike<{ data: unknown; error: unknown }>;
    };

    await (supabase.from("students") as unknown as Builder)
      .select("id")
      .eq("class_id", "c1")
      .is("archived_at", null);

    expect(supabase.callsFor("students")).toEqual([
      { table: "students", method: "select", args: ["id"] },
      { table: "students", method: "eq", args: ["class_id", "c1"] },
      { table: "students", method: "is", args: ["archived_at", null] },
    ]);
  });

  it("locks the operation type to the first terminal op called", async () => {
    // insert + select chain (e.g. .insert({...}).select('id').single())
    // should resolve via the `students.insert` response, not `students.select`.
    const supabase = createMockSupabase({
      responses: {
        "students.insert": { data: { id: "from-insert" }, error: null },
        "students.select": { data: { id: "from-select" }, error: null },
      },
    });

    type Builder = {
      insert: (v: unknown) => Builder;
      select: (...a: unknown[]) => Builder;
      single: () => PromiseLike<{ data: { id: string } | null; error: unknown }>;
    };

    const result = await (supabase.from("students") as unknown as Builder)
      .insert({ full_name: "x" })
      .select("id")
      .single();
    expect(result.data).toEqual({ id: "from-insert" });
  });

  it("callsFor scopes to a single table", async () => {
    const supabase = createMockSupabase();
    type Builder = {
      select: () => PromiseLike<unknown>;
      insert: (v: unknown) => PromiseLike<unknown>;
    };
    await (supabase.from("students") as unknown as Builder).select();
    await (supabase.from("attendance") as unknown as Builder).insert({});
    expect(supabase.callsFor("students").map((c) => c.method)).toEqual([
      "select",
    ]);
    expect(supabase.callsFor("attendance").map((c) => c.method)).toEqual([
      "insert",
    ]);
  });
});
