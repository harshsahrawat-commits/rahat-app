import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase } from "@/lib/test-utils/supabase-mock";

const { mockedCreateClient } = vi.hoisted(() => ({ mockedCreateClient: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: mockedCreateClient }));

const { mockCurrentActor } = vi.hoisted(() => ({ mockCurrentActor: vi.fn() }));
vi.mock("@/lib/supabase/access", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/supabase/access")>();
  const { fakeActorForAction } = await import("@/lib/test-utils/actor-for-action");
  return {
    ...actual,
    currentActor: mockCurrentActor,
    actorForAction: fakeActorForAction({ couldntReach: actual.COULDNT_REACH, currentActor: mockCurrentActor }),
  };
});

import { resolveDocument } from "./resolve-document";

const SCHOOL = "school-1";
const STAFF = "staff-1";

function admissionField(value: string | null, grounded = true, confidence = 0.95) {
  return { value, grounded, confidence, source_region: null };
}

function docRow(overrides?: Record<string, unknown>) {
  return {
    id: "d1",
    doc_type: "id_card_form",
    extraction_status: "staged",
    extraction: {
      ocr: {},
      fields: {
        schema: "identity_form",
        fields: {
          admission_no: admissionField("223184"),
        },
      },
    },
    ...overrides,
  };
}

// One client for everything — since ADR 0011 the school-wide students lookup
// runs under the caller's own session, so the students response lives on the
// same mock as documents/events.
function rlsMock(
  students: { id: string; admission_no: string | null }[] = [],
  overrides?: Record<string, unknown>,
) {
  return createMockSupabase({
    user: { id: "u1" },
    responses: {
      "documents.select": { data: docRow() },
      "documents.update": { data: [{ id: "d1" }] },
      // Serve the roster in range-sized slices, exactly like PostgREST — the
      // lookup pages until an EMPTY page, so a stub that returned the whole
      // array for every range would never end.
      "students.select": (chain: { method: string; args: unknown[] }[]) => {
        const range = chain.find((c) => c.method === "range");
        if (!range) return { data: students };
        const [from, to] = range.args as [number, number];
        return { data: students.slice(from, to + 1) };
      },
      "events.insert": { error: null },
      ...overrides,
    },
  });
}

function studentsQueried(mock: ReturnType<typeof createMockSupabase>): boolean {
  return mock.callsFor("students").length > 0;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  mockCurrentActor.mockResolvedValue({ schoolId: SCHOOL, staffId: STAFF });
});

describe("resolveDocument — happy path", () => {
  it("writes a matched resolution.v1 note, ids only, and one non-PII event", async () => {
    const rls = rlsMock([
      { id: "s1", admission_no: "223184" },
      { id: "s2", admission_no: "999" },
    ]);
    mockedCreateClient.mockResolvedValue(rls as never);

    expect(await resolveDocument("d1")).toEqual({ ok: true, outcome: "matched" });

    const update = rls.callsFor("documents").find((c) => c.method === "update");
    const patch = update!.args[0] as { resolved_links: Record<string, unknown> };
    expect(patch.resolved_links.schema).toBe("resolution.v1");
    expect(patch.resolved_links.outcome).toBe("matched");
    expect(patch.resolved_links.candidates).toEqual([
      { student_id: "s1", match_type: "admission_no_exact" },
    ]);
    // no names anywhere in the note
    expect(JSON.stringify(patch.resolved_links)).not.toContain("full_name");

    // THE FENCE: the school-wide lookup is pinned to the caller's school
    const studentEqs = rls
      .callsFor("students")
      .filter((c) => c.method === "eq")
      .map((c) => c.args);
    expect(studentEqs).toContainEqual(["school_id", SCHOOL]);

    // the note write is conditional on the doc still being 'staged'
    const docEqs = rls
      .callsFor("documents")
      .filter((c) => c.method === "eq")
      .map((c) => c.args);
    expect(docEqs).toContainEqual(["extraction_status", "staged"]);

    // event carries outcome + counts, never the admission number itself
    const event = rls.callsFor("events").find((c) => c.method === "insert");
    const payload = (event!.args[0] as { payload: Record<string, unknown> }).payload;
    expect(payload.outcome).toBe("matched");
    expect(payload.candidate_count).toBe(1);
    expect(payload.key_grounded).toBe(true);
    expect(JSON.stringify(payload)).not.toContain("223184");
  });

  it("pages past PostgREST's row cap: a match on row 1001 is still found", async () => {
    // PostgREST truncates a single response at db-max-rows (1000) silently —
    // without pagination the 1001st student reads as a false "no_match" and a
    // duplicate child gets created at review. The mock serves the dataset in
    // range-sized slices, exactly like PostgREST would.
    const roster = Array.from({ length: 1000 }, (_, i) => ({
      id: `filler-${i}`,
      admission_no: `F-${i}`,
    }));
    roster.push({ id: "s-late", admission_no: "223184" }); // row 1001
    const rls = rlsMock(roster);
    mockedCreateClient.mockResolvedValue(rls as never);

    expect(await resolveDocument("d1")).toEqual({ ok: true, outcome: "matched" });
    const patch = rls.callsFor("documents").find((c) => c.method === "update")!
      .args[0] as { resolved_links: { candidates: { student_id: string }[] } };
    expect(patch.resolved_links.candidates).toEqual([
      { student_id: "s-late", match_type: "admission_no_exact" },
    ]);
    // 1000 rows, then the 1001st, then the empty page that ends the loop —
    // termination is on an EMPTY page, never on a short one.
    expect(rls.callsFor("students").filter((c) => c.method === "range")).toHaveLength(3);
  });

  it("a server cap BELOW the page size still reads the whole register", async () => {
    // The termination bug this guards: if the project's max-rows is set under
    // PAGE_SIZE, every page comes back "short". Stopping on a short page would
    // read 500 of 1200 students and call the 1201st admission number a
    // no_match — a duplicate child, manufactured by the guard against them.
    const roster = Array.from({ length: 1200 }, (_, i) => ({
      id: `filler-${i}`,
      admission_no: `F-${i}`,
    }));
    roster.push({ id: "s-capped", admission_no: "223184" }); // row 1201
    const SERVER_CAP = 500;
    const rls = rlsMock([], {
      "students.select": (chain: { method: string; args: unknown[] }[]) => {
        const range = chain.find((c) => c.method === "range");
        const [from, to] = range!.args as [number, number];
        return { data: roster.slice(from, Math.min(to + 1, from + SERVER_CAP)) };
      },
    });
    mockedCreateClient.mockResolvedValue(rls as never);

    expect(await resolveDocument("d1")).toEqual({ ok: true, outcome: "matched" });
    const patch = rls.callsFor("documents").find((c) => c.method === "update")!
      .args[0] as { resolved_links: { candidates: { student_id: string }[] } };
    expect(patch.resolved_links.candidates).toEqual([
      { student_id: "s-capped", match_type: "admission_no_exact" },
    ]);
    // 500 + 500 + 201 + the empty page: the cursor advances by rows RECEIVED.
    expect(rls.callsFor("students").filter((c) => c.method === "range")).toHaveLength(4);
  });

  it("normalizes both sides: a messy DB value still matches a messy read", async () => {
    const rls = rlsMock([{ id: "s5", admission_no: "A-1042" }], {
      "documents.select": {
        data: docRow({
          extraction: {
            fields: { schema: "identity_form", fields: { admission_no: admissionField(" a-1042 ") } },
          },
        }),
      },
    });
    mockedCreateClient.mockResolvedValue(rls as never);

    expect(await resolveDocument("d1")).toEqual({ ok: true, outcome: "matched" });
  });

  it("reports every record sharing the number as 'multiple'", async () => {
    const rls = rlsMock([
      { id: "s1", admission_no: "223184" },
      { id: "s7", admission_no: "223184" },
    ]);
    mockedCreateClient.mockResolvedValue(rls as never);

    expect(await resolveDocument("d1")).toEqual({ ok: true, outcome: "multiple" });
    const patch = rls.callsFor("documents").find((c) => c.method === "update")!
      .args[0] as { resolved_links: { candidates: unknown[] } };
    expect(patch.resolved_links.candidates).toHaveLength(2);
  });

  it("an ungrounded key still matches but is marked (match-but-mark)", async () => {
    const rls = rlsMock([{ id: "s1", admission_no: "223184" }], {
      "documents.select": {
        data: docRow({
          extraction: {
            fields: {
              schema: "identity_form",
              fields: { admission_no: admissionField("223184", false, 0) },
            },
          },
        }),
      },
    });
    mockedCreateClient.mockResolvedValue(rls as never);

    await resolveDocument("d1");
    const patch = rls.callsFor("documents").find((c) => c.method === "update")!
      .args[0] as { resolved_links: { key: { grounded: boolean } } };
    expect(patch.resolved_links.key.grounded).toBe(false);
    const event = rls.callsFor("events").find((c) => c.method === "insert");
    expect((event!.args[0] as { payload: { key_grounded: boolean } }).payload.key_grounded).toBe(false);
  });
});

describe("resolveDocument — no key, no lookup", () => {
  it("records an explicit 'no_key' and never queries students", async () => {
    const rls = rlsMock([], {
      "documents.select": {
        data: docRow({
          extraction: {
            fields: { schema: "identity_form", fields: { admission_no: admissionField(null) } },
          },
        }),
      },
    });
    mockedCreateClient.mockResolvedValue(rls as never);

    expect(await resolveDocument("d1")).toEqual({ ok: true, outcome: "no_key" });
    expect(studentsQueried(rls)).toBe(false);

    const patch = rls.callsFor("documents").find((c) => c.method === "update")!
      .args[0] as { resolved_links: { outcome: string; key: unknown } };
    expect(patch.resolved_links.outcome).toBe("no_key");
    expect(patch.resolved_links.key).toBeNull();
  });

  it("zero hits is an explicit 'no_match'", async () => {
    const rls = rlsMock([{ id: "s2", admission_no: "999" }]);
    mockedCreateClient.mockResolvedValue(rls as never);

    expect(await resolveDocument("d1")).toEqual({ ok: true, outcome: "no_match" });
  });
});

describe("resolveDocument — scope and state guards", () => {
  it("skips a non-identity document without looking anything up", async () => {
    const rls = rlsMock([], {
      "documents.select": { data: docRow({ doc_type: null }) },
    });
    mockedCreateClient.mockResolvedValue(rls as never);

    expect(await resolveDocument("d1")).toEqual({
      ok: true,
      skipped: "not-an-identity-form",
    });
    expect(studentsQueried(rls)).toBe(false);
    expect(rls.callsFor("documents").some((c) => c.method === "update")).toBe(false);
  });

  it("is not-ready before typed extraction has run", async () => {
    const rls = rlsMock([], {
      "documents.select": { data: docRow({ extraction_status: "extracted" }) },
    });
    mockedCreateClient.mockResolvedValue(rls as never);
    expect(await resolveDocument("d1")).toEqual({ ok: false, reason: "not-ready" });
    expect(studentsQueried(rls)).toBe(false);
  });

  it("is a calm no-op once a human has reviewed (never rewrites)", async () => {
    const rls = rlsMock([], {
      "documents.select": { data: docRow({ extraction_status: "reviewed" }) },
    });
    mockedCreateClient.mockResolvedValue(rls as never);
    expect(await resolveDocument("d1")).toEqual({ ok: true, alreadyDone: true });
    expect(rls.callsFor("documents").some((c) => c.method === "update")).toBe(false);
  });

  it("treats a concurrent review (zero-row update) as alreadyDone, no event", async () => {
    const rls = rlsMock([{ id: "s1", admission_no: "223184" }], {
      "documents.update": { data: [] },
    });
    mockedCreateClient.mockResolvedValue(rls as never);

    expect(await resolveDocument("d1")).toEqual({ ok: true, alreadyDone: true });
    expect(rls.callsFor("events").some((c) => c.method === "insert")).toBe(false);
  });

  it("returns not-found for a doc outside the caller's school", async () => {
    const rls = rlsMock([], { "documents.select": { data: null } });
    mockedCreateClient.mockResolvedValue(rls as never);
    expect(await resolveDocument("d1")).toEqual({ ok: false, reason: "not-found" });
    expect(studentsQueried(rls)).toBe(false);
  });

  it("fails calmly (and loudly in logs) when the students lookup errors — nothing written", async () => {
    const rls = rlsMock([], {
      "students.select": { data: null, error: { message: "boom" } },
    });
    mockedCreateClient.mockResolvedValue(rls as never);

    expect(await resolveDocument("d1")).toEqual({ ok: false, reason: "resolve-failed" });
    expect(rls.callsFor("documents").some((c) => c.method === "update")).toBe(false);
    expect(console.error).toHaveBeenCalled();
  });

  it("fails calmly (and loudly in logs) when the note write errors — no event", async () => {
    const rls = rlsMock([{ id: "s1", admission_no: "223184" }], {
      "documents.update": { data: null, error: { message: "boom" } },
    });
    mockedCreateClient.mockResolvedValue(rls as never);

    expect(await resolveDocument("d1")).toEqual({ ok: false, reason: "resolve-failed" });
    expect(rls.callsFor("events").some((c) => c.method === "insert")).toBe(false);
    expect(console.error).toHaveBeenCalled();
  });

  it("bails on a missing actor", async () => {
    mockCurrentActor.mockResolvedValue(null);
    mockedCreateClient.mockResolvedValue(createMockSupabase({ user: null }) as never);
    expect(await resolveDocument("d1")).toEqual({ ok: false, error: "Please sign in again." });
  });
});
