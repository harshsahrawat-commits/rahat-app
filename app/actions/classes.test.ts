import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import { archiveClass, createClass } from "./classes";
import { createClient } from "@/lib/supabase/server";
import { revalidatePath } from "next/cache";
import {
  createMockSupabase,
  type MockSupabase,
} from "@/lib/test-utils/supabase-mock";

const mockedCreateClient = vi.mocked(createClient);
const mockedRevalidatePath = vi.mocked(revalidatePath);

function setupClient(supabase: MockSupabase) {
  mockedCreateClient.mockResolvedValue(supabase as never);
}

beforeEach(() => {
  mockedCreateClient.mockReset();
  mockedRevalidatePath.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

// createClass success path uses next/navigation's redirect() which throws a
// NEXT_REDIRECT — that's harder to mock, so we exercise only the validation
// FAILURE paths here. Length and other validation runs before any DB call or
// redirect, so these tests don't need redirect mocking. Full success-path
// coverage is still pending; tracked alongside the create-flow integration
// test work.
describe("createClass — validation failure paths", () => {
  function form(fields: Record<string, string>): FormData {
    const fd = new FormData();
    for (const [k, v] of Object.entries(fields)) fd.set(k, v);
    return fd;
  }

  it("returns 'Sign in again.' when no user", async () => {
    const supabase = createMockSupabase({ user: null });
    setupClient(supabase);

    const r = await createClass(
      form({
        name: "Class 4-A",
        subject: "Hindi",
        section: "A",
        academic_year: "2026-27",
      }),
    );

    expect(r).toEqual({ ok: false, error: "Sign in again." });
    expect(supabase.callsFor("classes")).toHaveLength(0);
  });

  it("rejects an over-long class name with class-specific microcopy", async () => {
    // className limit is 60. 61 chars triggers the length check before any
    // DB call or redirect.
    const supabase = createMockSupabase({ user: { id: "t1" } });
    setupClient(supabase);

    const r = await createClass(
      form({
        name: "a".repeat(61),
        subject: "Hindi",
        academic_year: "2026-27",
      }),
    );

    expect(r).toEqual({ ok: false, error: "That class name is too long." });
    expect(supabase.callsFor("classes")).toHaveLength(0);
  });

  it("rejects an over-long subject", async () => {
    // classSubject limit is 40. 41 chars rejects.
    const supabase = createMockSupabase({ user: { id: "t1" } });
    setupClient(supabase);

    const r = await createClass(
      form({
        name: "Class 4-A",
        subject: "a".repeat(41),
        academic_year: "2026-27",
      }),
    );

    expect(r).toEqual({ ok: false, error: "That subject is too long." });
  });

  it("rejects an over-long section", async () => {
    // classSection limit is 16.
    const supabase = createMockSupabase({ user: { id: "t1" } });
    setupClient(supabase);

    const r = await createClass(
      form({
        name: "Class 4-A",
        subject: "Hindi",
        section: "a".repeat(17),
        academic_year: "2026-27",
      }),
    );

    expect(r).toEqual({ ok: false, error: "That section is too long." });
  });

  it("rejects a non-integer grade (smallint would silently round it)", async () => {
    const supabase = createMockSupabase({ user: { id: "t1" } });
    setupClient(supabase);

    const r = await createClass(
      form({
        name: "Class 4-A",
        subject: "Hindi",
        grade: "4.5",
        academic_year: "2026-27",
      }),
    );

    expect(r).toEqual({
      ok: false,
      error: "Grade should be a whole number between 1 and 12.",
    });
    expect(supabase.callsFor("classes")).toHaveLength(0);
  });
});

describe("archiveClass", () => {
  it("returns 'Sign in again.' when no user", async () => {
    const supabase = createMockSupabase({ user: null });
    setupClient(supabase);

    const r = await archiveClass("c1");

    expect(r).toEqual({ ok: false, error: "Sign in again." });
    expect(supabase.callsFor("classes")).toHaveLength(0);
    expect(mockedRevalidatePath).not.toHaveBeenCalled();
  });

  it("sets archived_at to a non-null ISO timestamp scoped by id and school_id", async () => {
    const supabase = createMockSupabase({
      user: { id: "teacher-7" },
      responses: {
        "staff.select": {
          data: [{ id: "st1", school_id: "school-1", role: "principal" }],
          error: null,
        },
        "classes.update": { data: [{ id: "c1" }], error: null },
      },
    });
    setupClient(supabase);

    const before = Date.now();
    const r = await archiveClass("c1");
    const after = Date.now();

    expect(r).toEqual({ ok: true });

    const update = supabase
      .callsFor("classes")
      .find((c) => c.method === "update");
    const archivedAt = (update?.args[0] as { archived_at: string }).archived_at;
    expect(typeof archivedAt).toBe("string");
    const ts = Date.parse(archivedAt);
    expect(ts).toBeGreaterThanOrEqual(before);
    expect(ts).toBeLessThanOrEqual(after);

    const eqCalls = supabase
      .callsFor("classes")
      .filter((c) => c.method === "eq");
    expect(eqCalls.map((c) => c.args)).toContainEqual(["id", "c1"]);
    expect(eqCalls.map((c) => c.args)).toContainEqual([
      "school_id",
      "school-1",
    ]);

    // Dashboard depends on this revalidate to drop the archived class.
    expect(mockedRevalidatePath).toHaveBeenCalledWith("/[school]", "layout");
  });

  it("returns 'Couldn't archive the class.' on DB error and skips the revalidate", async () => {
    const supabase = createMockSupabase({
      user: { id: "t1" },
      responses: {
        "staff.select": {
          data: [{ id: "st1", school_id: "school-1", role: "principal" }],
          error: null,
        },
        "classes.update": { error: { message: "boom" } },
      },
    });
    setupClient(supabase);

    const r = await archiveClass("c1");

    expect(r).toEqual({ ok: false, error: "Couldn't archive the class." });
    expect(mockedRevalidatePath).not.toHaveBeenCalled();
  });

  it("reports not-found when the update matches zero rows (stale/forged id, not a phantom success)", async () => {
    const supabase = createMockSupabase({
      user: { id: "t1" },
      responses: {
        "staff.select": {
          data: [{ id: "st1", school_id: "school-1", role: "principal" }],
          error: null,
        },
        "classes.update": { data: [], error: null },
      },
    });
    setupClient(supabase);

    const r = await archiveClass("c-stale");

    expect(r).toEqual({ ok: false, error: "That class no longer exists." });
    expect(mockedRevalidatePath).not.toHaveBeenCalled();
  });
});
