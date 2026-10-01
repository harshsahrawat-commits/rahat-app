import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

const { mockedCreateClient } = vi.hoisted(() => ({ mockedCreateClient: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: mockedCreateClient }));

const { mockCurrentStaff } = vi.hoisted(() => ({ mockCurrentStaff: vi.fn() }));
vi.mock("@/lib/supabase/access", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/supabase/access")>();
  const { fakeActorForAction } = await import("@/lib/test-utils/actor-for-action");
  return {
    ...actual,
    currentStaff: mockCurrentStaff,
    actorForAction: fakeActorForAction({ couldntReach: actual.COULDNT_REACH, currentStaff: mockCurrentStaff }),
  };
});

import { runTriage } from "./triage-engine";

const SCHOOL = "school-1";
const STAFF = "staff-1";
const DOC = "d1";

// Synthetic values only — never real students from the gold corpus photos.
function extractedField(value: string | null, over: Record<string, unknown> = {}) {
  return {
    value,
    confidence: value === null ? 0 : 0.95,
    grounded: value !== null,
    source_region: value === null ? null : { page: 1, box: { x: 0.1, y: 0.1, w: 0.2, h: 0.05 } },
    ...over,
  };
}

function cleanExtraction(over: Record<string, unknown> = {}) {
  return {
    ocr: {},
    fields: {
      schema: "identity_form",
      fields: {
        full_name: extractedField("AARAV VERMA"),
        date_of_birth: extractedField("2017-04-12"),
        admission_no: extractedField("501234"),
        father_name: extractedField("RAKESH VERMA"),
        mother_name: extractedField(null),
        ...over,
      },
    },
  };
}

function resolution(outcome: string, candidateIds: string[] = []) {
  return {
    schema: "resolution.v1",
    resolved_at: "2026-07-06T09:00:00.000Z",
    tier: "admission_no_exact",
    key:
      outcome === "no_key"
        ? null
        : { value: "501234", normalized: "501234", grounded: true, confidence: 0.95 },
    outcome,
    candidates: candidateIds.map((id) => ({ student_id: id, match_type: "admission_no_exact" })),
  };
}

function docRow(over: Record<string, unknown> = {}) {
  return {
    id: DOC,
    doc_type: "id_card_form",
    extraction_status: "staged",
    extraction: cleanExtraction(),
    resolved_links: resolution("no_match"),
    ...over,
  };
}

/** One teaching assignment row as staffDivisions reads it: the group, whether
 * it has closed, and the halves of the Sections it draws from. */
function teaches(...divisions: string[]) {
  return {
    teaching_groups: {
      closed_on: null as string | null,
      teaching_group_sections: divisions.map((division) => ({ sections: { division } })),
    },
  };
}

function engineMock(responses: MockResponses = {}) {
  return createMockSupabase({
    user: { id: "u1" },
    responses: {
      "documents.select": { data: docRow() },
      // What the capturer holds today (step 5a): one open group drawn from a
      // primary Section, so a new child takes the primary half.
      "teaching_assignments.select": { data: [teaches("primary")] },
      "responsibility_assignments.select": { data: [] },
      "students.select": { data: [] },
      "verification_tasks.select": { data: [] },
      "verification_tasks.insert": { error: null },
      "events.insert": { error: null },
      "rpc.commit_document_identity": {
        data: { outcome: "committed", student_id: "new-student", created: true },
      },
      ...responses,
    },
  });
}

function asOffice() {
  mockCurrentStaff.mockResolvedValue([{ id: STAFF, school_id: SCHOOL, role: "office" }]);
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  asOffice();
});

describe("runTriage — guards", () => {
  it("bails calmly when signed out", async () => {
    mockCurrentStaff.mockResolvedValue([]);
    mockedCreateClient.mockResolvedValue(engineMock() as never);
    expect(await runTriage(DOC)).toEqual({ ok: false, error: "Sign in again." });
  });

  it("a document outside the caller's school is not found", async () => {
    const rls = engineMock({ "documents.select": { data: null } });
    mockedCreateClient.mockResolvedValue(rls as never);
    expect(await runTriage(DOC)).toEqual({ ok: false, reason: "not-found" });
  });

  it("a pending document is not ready; a committed one is already done", async () => {
    let rls = engineMock({
      "documents.select": { data: docRow({ extraction_status: "pending" }) },
    });
    mockedCreateClient.mockResolvedValue(rls as never);
    expect(await runTriage(DOC)).toEqual({ ok: true, skipped: "not-ready" });

    rls = engineMock({
      "documents.select": { data: docRow({ extraction_status: "committed" }) },
    });
    mockedCreateClient.mockResolvedValue(rls as never);
    expect(await runTriage(DOC)).toEqual({ ok: true, skipped: "already-done" });
  });

  it("a non-identity document is skipped, never committed, never tasked", async () => {
    const rls = engineMock({
      "documents.select": { data: docRow({ doc_type: null }) },
    });
    mockedCreateClient.mockResolvedValue(rls as never);
    expect(await runTriage(DOC)).toEqual({ ok: true, skipped: "not-an-identity-form" });
    expect(rls.callsFor("rpc.commit_document_identity")).toHaveLength(0);
    expect(rls.callsFor("verification_tasks")).toHaveLength(0);
  });
});

describe("runTriage — the clean commit path", () => {
  it("a clean new student commits via the atomic function, as the capturer", async () => {
    const rls = engineMock();
    mockedCreateClient.mockResolvedValue(rls as never);

    expect(await runTriage(DOC)).toEqual({
      ok: true,
      outcome: "committed",
      studentId: "new-student",
    });

    const rpc = rls.callsFor("rpc.commit_document_identity");
    expect(rpc).toHaveLength(1);
    const args = rpc[0]!.args[0] as Record<string, unknown>;
    expect(args.p_mode).toBe("new");
    expect(args.p_division).toBe("primary");
    // The automatic path never chooses a Class: the child is admitted and
    // listed "Not placed in a Section" for the office (ADR 0012, #77).
    expect(args.p_class_level_id).toBeNull();
    expect(args.p_commit_key).toBe(DOC);
    expect(args.p_admission_normalized).toBe("501234");
    const fields = args.p_fields as Record<string, { status: string; source: string }>;
    // null fields are omitted; committed values are document-sourced and
    // unconfirmed (invariant 7a — the pipeline never mints "verified")
    expect(Object.keys(fields).sort()).toEqual([
      "admission_no",
      "date_of_birth",
      "father_name",
      "full_name",
    ]);
    expect(Object.values(fields).every((f) => f.status === "unconfirmed")).toBe(true);
    expect(Object.values(fields).every((f) => f.source === "document")).toBe(true);
  });

  it("a corroborated match attaches to the existing student", async () => {
    const rls = engineMock({
      "documents.select": {
        data: docRow({ resolved_links: resolution("matched", ["stu-9"]) }),
      },
      "students.select": {
        data: [
          {
            id: "stu-9",
            full_name: "AARAV VERMA",
            date_of_birth: "2017-04-12",
            admission_no: "501234",
            father_name: "RAKESH VERMA",
            mother_name: null,
            division: "primary",
          },
        ],
      },
      "rpc.commit_document_identity": {
        data: { outcome: "committed", student_id: "stu-9", created: false },
      },
    });
    mockedCreateClient.mockResolvedValue(rls as never);

    expect(await runTriage(DOC)).toEqual({ ok: true, outcome: "attached", studentId: "stu-9" });
    const args = rls.callsFor("rpc.commit_document_identity")[0]!.args[0] as Record<
      string,
      unknown
    >;
    expect(args.p_mode).toBe("attach");
    expect(args.p_student_id).toBe("stu-9");
    expect(args.p_division).toBeNull();
  });

  it("an already-committed document is a calm no-op (idempotent chain retry)", async () => {
    const rls = engineMock({
      "rpc.commit_document_identity": {
        data: { outcome: "already_committed", idempotent: true, student_id: "s" },
      },
    });
    mockedCreateClient.mockResolvedValue(rls as never);
    expect(await runTriage(DOC)).toEqual({ ok: true, skipped: "already-done" });
  });
});

describe("runTriage — the exception path (invariant 7b)", () => {
  it("a doubted form becomes routed tasks + a non-PII triage event, and never commits", async () => {
    // An ungrounded KEY field is a blocking doubt (Phase B keeps the anchors
    // strict), so the whole form still routes — the case this test pins.
    const rls = engineMock({
      "documents.select": {
        data: docRow({
          extraction: cleanExtraction({
            full_name: extractedField("SOMEONE", { grounded: false, confidence: 0 }),
          }),
        }),
      },
    });
    mockedCreateClient.mockResolvedValue(rls as never);

    expect(await runTriage(DOC)).toEqual({ ok: true, outcome: "queued", taskCount: 1 });
    expect(rls.callsFor("rpc.commit_document_identity")).toHaveLength(0);

    const insert = rls
      .callsFor("verification_tasks")
      .find((c) => c.method === "insert");
    const rows = insert!.args[0] as Array<Record<string, unknown>>;
    expect(rows).toHaveLength(1);
    expect(rows[0]!.reason).toBe("ungrounded_field");
    expect(rows[0]!.field).toBe("full_name");
    expect(rows[0]!.route_target).toBe("clerk");
    expect(rows[0]!.created_by).toBe(STAFF);
    // details carry ids/enums only — never the doubted value itself
    expect(JSON.stringify(rows[0]!.details)).not.toContain("SOMEONE");

    const event = rls.callsFor("events").find((c) => c.method === "insert");
    const payload = (event!.args[0] as { payload: Record<string, unknown> }).payload;
    expect(payload.decision).toBe("exception");
    expect(JSON.stringify(payload)).not.toContain("SOMEONE");
  });

  it("re-running triage never stacks duplicate doubts in the queue", async () => {
    const rls = engineMock({
      "documents.select": {
        data: docRow({
          extraction: cleanExtraction({
            full_name: extractedField("SOMEONE", { grounded: false, confidence: 0 }),
          }),
        }),
      },
      "verification_tasks.select": {
        data: [{ reason: "ungrounded_field", field: "full_name" }],
      },
    });
    mockedCreateClient.mockResolvedValue(rls as never);

    expect(await runTriage(DOC)).toEqual({ ok: true, outcome: "queued", taskCount: 0 });
    expect(
      rls.callsFor("verification_tasks").filter((c) => c.method === "insert"),
    ).toHaveLength(0);
  });

  it("a teacher with two divisions routes a new student to the clerk (division ambiguous)", async () => {
    mockCurrentStaff.mockResolvedValue([{ id: STAFF, school_id: SCHOOL, role: "teacher" }]);
    const rls = engineMock({
      "teaching_assignments.select": { data: [teaches("primary"), teaches("secondary")] },
    });
    mockedCreateClient.mockResolvedValue(rls as never);

    expect(await runTriage(DOC)).toEqual({ ok: true, outcome: "queued", taskCount: 1 });
    const insert = rls.callsFor("verification_tasks").find((c) => c.method === "insert");
    const rows = insert!.args[0] as Array<Record<string, unknown>>;
    expect(rows[0]!.reason).toBe("division_ambiguous");
  });

  it("a closed teaching group confers no authority", async () => {
    mockCurrentStaff.mockResolvedValue([{ id: STAFF, school_id: SCHOOL, role: "teacher" }]);
    const closed = teaches("secondary");
    closed.teaching_groups.closed_on = "2026-01-01";
    const rls = engineMock({
      "teaching_assignments.select": { data: [teaches("primary"), closed] },
    });
    mockedCreateClient.mockResolvedValue(rls as never);
    // only the open primary group counts → unambiguous → commit
    expect(await runTriage(DOC)).toEqual({
      ok: true,
      outcome: "committed",
      studentId: "new-student",
    });
  });

  it("being Class teacher of a Section gives the capturer that Section's half", async () => {
    mockCurrentStaff.mockResolvedValue([{ id: STAFF, school_id: SCHOOL, role: "teacher" }]);
    const rls = engineMock({
      "teaching_assignments.select": { data: [] },
      "responsibility_assignments.select": { data: [{ sections: { division: "secondary" } }] },
    });
    mockedCreateClient.mockResolvedValue(rls as never);
    expect(await runTriage(DOC)).toEqual({
      ok: true,
      outcome: "committed",
      studentId: "new-student",
    });
    const args = rls.callsFor("rpc.commit_document_identity")[0]!.args[0] as Record<string, unknown>;
    expect(args.p_division).toBe("secondary");
  });

  it("a failed read of who teaches what fails closed: triage never guesses authority", async () => {
    mockCurrentStaff.mockResolvedValue([{ id: STAFF, school_id: SCHOOL, role: "teacher" }]);
    const rls = engineMock({
      "responsibility_assignments.select": { data: null, error: { message: "connection refused" } },
    });
    mockedCreateClient.mockResolvedValue(rls as never);
    expect(await runTriage(DOC)).toEqual({ ok: false, reason: "triage-failed" });
    expect(rls.callsFor("rpc.commit_document_identity")).toHaveLength(0);
  });

  it("a commit refused by the wall becomes a routed doubt, not a silent failure", async () => {
    const rls = engineMock({
      "rpc.commit_document_identity": {
        error: { message: 'register_conflict: admission number already claimed in this school' },
      },
    });
    mockedCreateClient.mockResolvedValue(rls as never);

    expect(await runTriage(DOC)).toEqual({ ok: true, outcome: "queued", taskCount: 1 });
    const insert = rls.callsFor("verification_tasks").find((c) => c.method === "insert");
    const rows = insert!.args[0] as Array<Record<string, unknown>>;
    expect(rows[0]!.reason).toBe("register_conflict");
  });

  it("a stale_resolution doubt never pins the vanished student (the FK would refuse it)", async () => {
    const rls = engineMock({
      "documents.select": {
        // matched, but the candidate row is gone — hydration returns nothing
        data: docRow({ resolved_links: resolution("matched", ["stu-gone"]) }),
      },
      "students.select": { data: [] },
    });
    mockedCreateClient.mockResolvedValue(rls as never);

    expect(await runTriage(DOC)).toEqual({ ok: true, outcome: "queued", taskCount: 1 });
    const insert = rls.callsFor("verification_tasks").find((c) => c.method === "insert");
    const rows = insert!.args[0] as Array<Record<string, unknown>>;
    expect(rows[0]!.reason).toBe("stale_resolution");
    expect(rows[0]!.student_id).toBeNull();
    // the vanished id still travels in the non-PII details for the clerk
    expect((rows[0]!.details as { candidate_student_ids: string[] }).candidate_student_ids).toEqual(
      ["stu-gone"],
    );
  });

  it("a concurrent run that queued the same doubt first is a calm dedupe, not a failure", async () => {
    const rls = engineMock({
      "documents.select": {
        data: docRow({
          extraction: cleanExtraction({
            full_name: extractedField("SOMEONE", { grounded: false, confidence: 0 }),
          }),
        }),
      },
      "verification_tasks.insert": { error: { code: "23505", message: "duplicate key" } },
    });
    mockedCreateClient.mockResolvedValue(rls as never);
    expect(await runTriage(DOC)).toEqual({ ok: true, outcome: "queued", taskCount: 0 });
  });

  it("a partial-conflict race still writes the non-conflicting doubts (Fix 4)", async () => {
    // Two fresh BLOCKING doubts (two ungrounded KEY fields — Phase B keeps the
    // anchors strict, so both route); a concurrent run already queued the
    // full_name one between our dedupe read and this insert. Inserting one row
    // per statement means that single 23505 no longer aborts the admission_no
    // doubt — it is still written (invariant 7b: a partial race must never drop
    // a genuinely new doubt).
    const rls = engineMock({
      "documents.select": {
        data: docRow({
          extraction: cleanExtraction({
            full_name: extractedField("SOMEONE", { grounded: false, confidence: 0 }),
            admission_no: extractedField("501234", { grounded: false, confidence: 0 }),
          }),
        }),
      },
      "verification_tasks.insert": (chain) => {
        const insert = chain.find((c) => c.method === "insert");
        const row = (insert!.args[0] as Array<{ field: string | null }>)[0];
        return row.field === "full_name"
          ? { error: { code: "23505", message: "duplicate key" } }
          : { error: null };
      },
    });
    mockedCreateClient.mockResolvedValue(rls as never);

    expect(await runTriage(DOC)).toEqual({ ok: true, outcome: "queued", taskCount: 1 });

    const inserts = rls
      .callsFor("verification_tasks")
      .filter((c) => c.method === "insert");
    // one INSERT statement per fresh doubt — the conflicting row did not take
    // the other down with it.
    expect(inserts).toHaveLength(2);
    const insertedFields = inserts.map(
      (c) => (c.args[0] as Array<{ field: string | null }>)[0].field,
    );
    expect(insertedFields).toEqual(["full_name", "admission_no"]);

    // the triage event records the count actually inserted, not the doubt count
    const event = rls.callsFor("events").find((c) => c.method === "insert");
    const payload = (event!.args[0] as { payload: Record<string, unknown> }).payload;
    expect(payload.new_task_count).toBe(1);
    expect(payload.doubt_count).toBe(2);
  });

  it("a transient commit failure is retryable, not clerk spam", async () => {
    const rls = engineMock({
      "rpc.commit_document_identity": { error: { message: "connection reset" } },
    });
    mockedCreateClient.mockResolvedValue(rls as never);
    expect(await runTriage(DOC)).toEqual({ ok: false, reason: "triage-failed" });
    expect(
      rls.callsFor("verification_tasks").filter((c) => c.method === "insert"),
    ).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// Phase B — an ungrounded NON-KEY value commits, carrying its doubt as a
// field-level task rather than routing the whole form. The residual task is
// written BEFORE the commit (never droppable), pinned to the student after.
// ---------------------------------------------------------------------------

function residualEvent(rls: ReturnType<typeof engineMock>) {
  return rls
    .callsFor("events")
    .filter((c) => c.method === "insert")
    .map((c) => (c.args[0] as { payload: Record<string, unknown> }).payload)
    .find((p) => p.decision === "committed_with_residual_doubts");
}

describe("runTriage — the residual-commit path (Phase B)", () => {
  it("an ungrounded non-key value commits new: residual task first, pinned by the commit, one extra event", async () => {
    const rls = engineMock({
      "documents.select": {
        data: docRow({
          extraction: cleanExtraction({
            father_name: extractedField("RAKESH VERMA", { grounded: false, confidence: 0 }),
          }),
        }),
      },
    });
    mockedCreateClient.mockResolvedValue(rls as never);

    expect(await runTriage(DOC)).toEqual({
      ok: true,
      outcome: "committed",
      studentId: "new-student",
      taskCount: 1,
    });

    // the residual task is written BEFORE the commit rpc — a routed doubt must
    // never be droppable by a commit that then fails.
    const calls = rls.calls;
    const insertIdx = calls.findIndex(
      (c) => c.table === "verification_tasks" && c.method === "insert",
    );
    const rpcIdx = calls.findIndex((c) => c.table === "rpc.commit_document_identity");
    expect(insertIdx).toBeGreaterThanOrEqual(0);
    expect(rpcIdx).toBeGreaterThan(insertIdx);

    const insert = rls
      .callsFor("verification_tasks")
      .find((c) => c.method === "insert");
    const rows = insert!.args[0] as Array<Record<string, unknown>>;
    expect(rows).toHaveLength(1);
    expect(rows[0]!.reason).toBe("ungrounded_field");
    expect(rows[0]!.field).toBe("father_name");
    expect(rows[0]!.route_target).toBe("clerk");
    expect(rows[0]!.student_id).toBeNull(); // new student — not yet created
    // details carry ids/enums only — never the doubted value itself
    expect(JSON.stringify(rows[0]!.details)).not.toContain("RAKESH VERMA");

    // No follow-up update: the commit's link from the form to the new child
    // pins the null tasks in the database (document_links_pin_tasks, #110), so
    // a teacher's commit pins them too.
    expect(rls.callsFor("verification_tasks").filter((c) => c.method === "update")).toHaveLength(0);

    // exactly one extra ledger line, non-PII, describing the residual commit
    const payload = residualEvent(rls);
    expect(payload).toMatchObject({
      decision: "committed_with_residual_doubts",
      route_target: "clerk",
      doubt_count: 1,
      new_task_count: 1,
      reasons: ["ungrounded_field"],
    });
    expect(JSON.stringify(payload)).not.toContain("RAKESH VERMA");
  });

  it("an ungrounded non-key value on the attach path pins the residual task at insert (no post-commit update)", async () => {
    const rls = engineMock({
      "documents.select": {
        data: docRow({
          resolved_links: resolution("matched", ["stu-9"]),
          extraction: cleanExtraction({
            mother_name: extractedField("SUNITA VERMA", { grounded: false, confidence: 0 }),
          }),
        }),
      },
      "students.select": {
        data: [
          {
            id: "stu-9",
            full_name: "AARAV VERMA",
            date_of_birth: "2017-04-12",
            admission_no: "501234",
            father_name: "RAKESH VERMA",
            mother_name: null, // no stored mother_name → no value_conflict
            division: "primary",
          },
        ],
      },
      "rpc.commit_document_identity": {
        data: { outcome: "committed", student_id: "stu-9", created: false },
      },
    });
    mockedCreateClient.mockResolvedValue(rls as never);

    expect(await runTriage(DOC)).toEqual({
      ok: true,
      outcome: "attached",
      studentId: "stu-9",
      taskCount: 1,
    });

    const insert = rls.callsFor("verification_tasks").find((c) => c.method === "insert");
    const rows = insert!.args[0] as Array<Record<string, unknown>>;
    expect(rows[0]!.reason).toBe("ungrounded_field");
    expect(rows[0]!.field).toBe("mother_name");
    // the student already exists → pinned at insert, not by a later update
    expect(rows[0]!.student_id).toBe("stu-9");
    expect(rls.callsFor("verification_tasks").filter((c) => c.method === "update")).toHaveLength(0);

    expect(residualEvent(rls)).toMatchObject({
      decision: "committed_with_residual_doubts",
      doubt_count: 1,
      new_task_count: 1,
    });
  });

  it("a residual written before a FAILED commit stays open; the fallback adds only the new doubt, no duplicate", async () => {
    const rls = engineMock({
      "documents.select": {
        data: docRow({
          extraction: cleanExtraction({
            father_name: extractedField("RAKESH VERMA", { grounded: false, confidence: 0 }),
          }),
        }),
      },
      "rpc.commit_document_identity": {
        error: { message: "register_conflict: admission number already claimed in this school" },
      },
    });
    mockedCreateClient.mockResolvedValue(rls as never);

    expect(await runTriage(DOC)).toEqual({ ok: true, outcome: "queued", taskCount: 1 });

    // residual (pre-commit) then register_conflict (fallback) — each reason|field
    // exactly once; the pre-written residual is not duplicated.
    const inserts = rls.callsFor("verification_tasks").filter((c) => c.method === "insert");
    const reasons = inserts.map(
      (c) => (c.args[0] as Array<{ reason: string }>)[0].reason,
    );
    expect(reasons).toEqual(["ungrounded_field", "register_conflict"]);

    const calls = rls.calls;
    const residualIdx = calls.findIndex(
      (c) => c.table === "verification_tasks" && c.method === "insert",
    );
    const rpcIdx = calls.findIndex((c) => c.table === "rpc.commit_document_identity");
    expect(residualIdx).toBeGreaterThanOrEqual(0);
    expect(rpcIdx).toBeGreaterThan(residualIdx);
    // a failed commit never pins a student
    expect(rls.callsFor("verification_tasks").filter((c) => c.method === "update")).toHaveLength(0);
  });

  it("a commit-failure fallback dedupes against an already-open residual — no duplicate for the same reason|field", async () => {
    const rls = engineMock({
      "documents.select": {
        data: docRow({
          extraction: cleanExtraction({
            father_name: extractedField("RAKESH VERMA", { grounded: false, confidence: 0 }),
          }),
        }),
      },
      // the residual is already open from a prior attempt
      "verification_tasks.select": {
        data: [{ reason: "ungrounded_field", field: "father_name" }],
      },
      "rpc.commit_document_identity": {
        error: { message: "register_conflict: admission number already claimed in this school" },
      },
    });
    mockedCreateClient.mockResolvedValue(rls as never);

    expect(await runTriage(DOC)).toEqual({ ok: true, outcome: "queued", taskCount: 1 });

    // the residual was already open → deduped both in the pre-commit write and
    // the fallback; only the new register_conflict is inserted, exactly once.
    const inserts = rls.callsFor("verification_tasks").filter((c) => c.method === "insert");
    expect(inserts).toHaveLength(1);
    const rows = inserts[0]!.args[0] as Array<Record<string, unknown>>;
    expect(rows[0]!.reason).toBe("register_conflict");
  });

  it("a hard task-insert failure on the residual path fails closed — the commit rpc is never reached", async () => {
    const rls = engineMock({
      "documents.select": {
        data: docRow({
          extraction: cleanExtraction({
            father_name: extractedField("RAKESH VERMA", { grounded: false, confidence: 0 }),
          }),
        }),
      },
      // a hard (non-23505) error writing the residual task, BEFORE the commit
      "verification_tasks.insert": { error: { code: "23503", message: "fk violation" } },
    });
    mockedCreateClient.mockResolvedValue(rls as never);

    expect(await runTriage(DOC)).toEqual({ ok: false, reason: "triage-failed" });
    // write-before-commit ordering: a failed residual write must never let the
    // commit proceed (a routed doubt would otherwise be silently dropped).
    expect(rls.callsFor("rpc.commit_document_identity")).toHaveLength(0);
  });

  it("a fully clean commit writes no residual task and emits no residual event (byte-identical to today)", async () => {
    const rls = engineMock(); // cleanExtraction — all grounded, mother_name null
    mockedCreateClient.mockResolvedValue(rls as never);

    // return shape carries NO taskCount key on a zero-residual commit
    expect(await runTriage(DOC)).toEqual({
      ok: true,
      outcome: "committed",
      studentId: "new-student",
    });
    expect(
      rls.callsFor("verification_tasks").filter((c) => c.method === "insert"),
    ).toHaveLength(0);
    expect(residualEvent(rls)).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// The commit payload vs the DB grounding belt. commit_document_identity
// (migration 20260706140000) raises `ungrounded_commit` for any document-sourced
// field with grounded != true, so the payload must carry ONLY grounded values.
// The mocked rpc never runs that raise, so these pin the payload shape directly —
// the gap that let the Phase-B ungrounded residual reach the belt in prod.
// ---------------------------------------------------------------------------

function rpcFields(rls: ReturnType<typeof engineMock>): Record<string, { grounded: boolean }> {
  const rpc = rls.callsFor("rpc.commit_document_identity");
  const args = rpc[0]!.args[0] as Record<string, unknown>;
  return args.p_fields as Record<string, { grounded: boolean }>;
}

describe("runTriage — the commit payload excludes ungrounded values (belt collision)", () => {
  it("an ungrounded non-key residual commits the record but is NOT in the payload — it is routed, not stored", async () => {
    const rls = engineMock({
      "documents.select": {
        data: docRow({
          extraction: cleanExtraction({
            // grounded siblings carry the record; the ungrounded mother_name is
            // the Phase-B residual that must NOT reach the commit function.
            mother_name: extractedField("RAJESHWARI", { grounded: false, confidence: 0 }),
          }),
        }),
      },
    });
    mockedCreateClient.mockResolvedValue(rls as never);

    // the record still commits (via its grounded siblings), carrying one residual
    expect(await runTriage(DOC)).toEqual({
      ok: true,
      outcome: "committed",
      studentId: "new-student",
      taskCount: 1,
    });

    // the ungrounded mother_name is absent from the payload; its grounded
    // siblings are present — this is the pin the mocked-rpc gap needed.
    const fields = rpcFields(rls);
    expect(Object.keys(fields).sort()).toEqual([
      "admission_no",
      "date_of_birth",
      "father_name",
      "full_name",
    ]);
    expect(fields.mother_name).toBeUndefined();
    // the ungrounded value never travels in the commit payload at all
    const args = rls.callsFor("rpc.commit_document_identity")[0]!.args[0] as Record<string, unknown>;
    expect(JSON.stringify(args.p_fields)).not.toContain("RAJESHWARI");

    // the value is instead ROUTED: a field-level residual task, written BEFORE
    // the commit rpc (a routed doubt is never droppable by a later failure).
    const calls = rls.calls;
    const insertIdx = calls.findIndex(
      (c) => c.table === "verification_tasks" && c.method === "insert",
    );
    const rpcIdx = calls.findIndex((c) => c.table === "rpc.commit_document_identity");
    expect(insertIdx).toBeGreaterThanOrEqual(0);
    expect(rpcIdx).toBeGreaterThan(insertIdx);
    const rows = rls
      .callsFor("verification_tasks")
      .find((c) => c.method === "insert")!.args[0] as Array<Record<string, unknown>>;
    expect(rows[0]!.reason).toBe("ungrounded_field");
    expect(rows[0]!.field).toBe("mother_name");
  });

  it("a value grounded via the blind crop arbiter (grounded_via region_read) IS committed (Phase C fields still commit)", async () => {
    const rls = engineMock({
      "documents.select": {
        data: docRow({
          extraction: cleanExtraction({
            // grounded true, but earned via the region-read arbiter, not token
            // text — still a grounded value, so it belongs in the golden record.
            mother_name: extractedField("SUNITA VERMA", {
              grounded: true,
              grounded_via: "region_read",
            }),
          }),
        }),
      },
    });
    mockedCreateClient.mockResolvedValue(rls as never);

    // fully clean (mother_name is grounded) → a plain commit, no residual task
    expect(await runTriage(DOC)).toEqual({
      ok: true,
      outcome: "committed",
      studentId: "new-student",
    });

    const fields = rpcFields(rls);
    expect(fields.mother_name).toBeDefined();
    expect(fields.mother_name!.grounded).toBe(true);
    expect(
      rls.callsFor("verification_tasks").filter((c) => c.method === "insert"),
    ).toHaveLength(0);
  });

  it("defense in depth: an ungrounded_commit raise from the wall routes the form calmly, not triage-failed", async () => {
    // Unreachable after the payload fix (no ungrounded value is ever sent), so
    // the raise is injected here to prove doubtFromCommitError maps it: the form
    // routes as an ungrounded_field doubt instead of returning triage-failed.
    const rls = engineMock({
      "rpc.commit_document_identity": {
        error: {
          message: "ungrounded_commit: field mother_name is not grounded and not human-entered",
        },
      },
    });
    mockedCreateClient.mockResolvedValue(rls as never);

    expect(await runTriage(DOC)).toEqual({ ok: true, outcome: "queued", taskCount: 1 });
    const insert = rls.callsFor("verification_tasks").find((c) => c.method === "insert");
    const rows = insert!.args[0] as Array<Record<string, unknown>>;
    expect(rows[0]!.reason).toBe("ungrounded_field");
  });
});
