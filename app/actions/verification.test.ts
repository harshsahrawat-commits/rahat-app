import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

const { mockedCreateClient } = vi.hoisted(() => ({ mockedCreateClient: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: mockedCreateClient }));

const { mockRequireRole, mockCurrentActor } = vi.hoisted(() => ({
  mockRequireRole: vi.fn(),
  mockCurrentActor: vi.fn(),
}));
vi.mock("@/lib/supabase/access", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/supabase/access")>();
  const { fakeActorForAction } = await import("@/lib/test-utils/actor-for-action");
  return {
    ...actual,
    requireRole: mockRequireRole,
    currentActor: mockCurrentActor,
    actorForAction: fakeActorForAction({ couldntReach: actual.COULDNT_REACH, requireRole: mockRequireRole, currentActor: mockCurrentActor }),
  };
});

const { mockRevalidatePath } = vi.hoisted(() => ({ mockRevalidatePath: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: mockRevalidatePath }));

const { mockResolveDocument, mockRunTriage } = vi.hoisted(() => ({
  mockResolveDocument: vi.fn(),
  mockRunTriage: vi.fn(),
}));
vi.mock("@/lib/ingestion/resolve-document", () => ({ resolveDocument: mockResolveDocument }));
vi.mock("@/lib/ingestion/triage-engine", () => ({ runTriage: mockRunTriage }));

// The paid readers: never called for real in a unit test.
const { mockExtractDocument, mockExtractFields } = vi.hoisted(() => ({
  mockExtractDocument: vi.fn(),
  mockExtractFields: vi.fn(),
}));
vi.mock("@/lib/ingestion/extract", () => ({ extractDocument: mockExtractDocument }));
vi.mock("@/lib/ingestion/extract-fields", () => ({ extractFields: mockExtractFields }));

import {
  commitFromQueue,
  rejectFromQueue,
  resolveReviewedTask,
  rerunCheck,
  retryReading,
  keepOnFile,
} from "./verification";

const SCHOOL = "school-1";
const STAFF = "clerk-1";
const DOC = "d1";
// A Class of the school, chosen on the Tasks screen for a new child (#84).
const CLASS_IV = "c1a55000-0000-4000-8000-000000000004";

// Synthetic values only.
function extractedField(value: string | null, grounded = true) {
  return {
    value,
    confidence: value === null ? 0 : 0.9,
    grounded: value === null ? false : grounded,
    source_region: null,
  };
}

function docRow(over: Record<string, unknown> = {}) {
  return {
    id: DOC,
    doc_type: "id_card_form",
    extraction_status: "staged",
    extraction: {
      fields: {
        schema: "identity_form",
        fields: {
          full_name: extractedField("MEERA IYER"),
          date_of_birth: extractedField("2017-06-01"),
          admission_no: extractedField("602001"),
          father_name: extractedField("KARTHIK IYER", false), // the doubted one
          mother_name: extractedField(null),
        },
      },
    },
    ...over,
  };
}

// Build a docRow whose extraction carries the given field overrides (defaults
// mirror docRow's clean set) — used to plant an over-length or malformed
// ORIGINAL value the clerk never touched.
function docWithFields(fields: Record<string, ReturnType<typeof extractedField>>) {
  return docRow({
    extraction: {
      fields: {
        schema: "identity_form",
        fields: {
          full_name: extractedField("MEERA IYER"),
          date_of_birth: extractedField("2017-06-01"),
          admission_no: extractedField("602001"),
          father_name: extractedField("KARTHIK IYER", false),
          mother_name: extractedField(null),
          ...fields,
        },
      },
    },
  });
}

function queueMock(responses: MockResponses = {}) {
  return createMockSupabase({
    user: { id: "u1" },
    responses: {
      "documents.select": { data: docRow() },
      "documents.update": { data: [{ id: DOC }] },
      // One field-scoped doubt (on the ungrounded father_name) and one
      // document-level doubt — the shape most queued forms actually have.
      "verification_tasks.select": {
        data: [
          { id: "t-father", field: "father_name" },
          { id: "t-doc", field: null },
        ],
      },
      "verification_tasks.update": { data: [{ id: "t1" }, { id: "t2" }] },
      "events.insert": { error: null },
      "rpc.commit_document_identity": {
        data: { outcome: "committed", student_id: "stu-new", created: true },
      },
      ...responses,
    },
  });
}

/** A successful commit issues TWO updates on verification_tasks — the student
 * pin, then the resolve. Name the one under test rather than taking the first. */
function resolveUpdate(rls: ReturnType<typeof queueMock>) {
  return rls
    .callsFor("verification_tasks")
    .find(
      (c) =>
        c.method === "update" && (c.args[0] as { status?: string }).status === "resolved",
    );
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  mockRequireRole.mockResolvedValue(true);
  mockCurrentActor.mockResolvedValue({ schoolId: SCHOOL, staffId: STAFF });
});

describe("commitFromQueue — the clerk's commit", () => {
  it("only the office (and principal) can act on the queue", async () => {
    mockRequireRole.mockResolvedValue(false);
    mockedCreateClient.mockResolvedValue(queueMock() as never);
    expect(await commitFromQueue({ documentId: DOC, mode: "new", classLevelId: CLASS_IV })).toEqual({
      ok: false,
      error: "Only the office can do this.",
    });
  });

  it("commits a clerk-typed personal detail as human-entered but UNCONFIRMED, the rest as document reads", async () => {
    const rls = queueMock();
    mockedCreateClient.mockResolvedValue(rls as never);

    const result = await commitFromQueue({
      documentId: DOC,
      mode: "new",
      classLevelId: CLASS_IV,
      fixes: { father_name: "KARTHIK IYER" },
    });
    expect(result).toEqual({ ok: true, studentId: "stu-new" });

    const args = rls.callsFor("rpc.commit_document_identity")[0]!.args[0] as {
      p_fields: Record<string, { source: string; status: string; confidence: number }>;
      p_class_level_id: string;
      p_division: string | null;
      p_admission_normalized: string;
    };
    // The office names the Class the child joins (#84); only the automatic
    // path ever passes a half of the hidden split.
    expect(args.p_class_level_id).toBe(CLASS_IV);
    expect(args.p_division).toBeNull();
    expect(args.p_admission_normalized).toBe("602001");
    // The clerk TYPED a parent-verifiable field: human-entered (so the wall's
    // grounded-only belt lets it through) but never verified by them — only the
    // parent can confirm their own details (locked rule, 2026-07-21).
    expect(args.p_fields.father_name).toMatchObject({
      source: "staff",
      status: "unconfirmed",
      confidence: 1,
    });
    // an untouched clean field: still just a document read (invariant 7a)
    expect(args.p_fields.full_name).toMatchObject({
      source: "document",
      status: "unconfirmed",
    });

    // every settled task on the doc resolves, attributed to the clerk
    expect(resolveUpdate(rls)!.args[0]).toMatchObject({
      status: "resolved",
      resolved_by: STAFF,
      resolution_action: "added",
    });
    expect(mockRevalidatePath).toHaveBeenCalled();
  });

  it("a new student needs the Class they join — the queue never guesses a placement", async () => {
    mockedCreateClient.mockResolvedValue(queueMock() as never);
    expect(await commitFromQueue({ documentId: DOC, mode: "new" })).toEqual({
      ok: false,
      error: "Choose the Class the child joins first.",
    });
    // A half of the hidden split is no answer: the screen never shows it (#84).
    expect(await commitFromQueue({ documentId: DOC, mode: "new", classLevelId: "primary" })).toEqual({
      ok: false,
      error: "Choose the Class the child joins first.",
    });
  });

  it("validates the clerk's corrections before anything is written", async () => {
    const rls = queueMock();
    mockedCreateClient.mockResolvedValue(rls as never);
    const bad = await commitFromQueue({
      documentId: DOC,
      mode: "new",
      classLevelId: CLASS_IV,
      fixes: { date_of_birth: "01/06/2017" },
    });
    expect(bad).toEqual({ ok: false, error: "Enter the date of birth as YYYY-MM-DD." });
    expect(rls.callsFor("rpc.commit_document_identity")).toHaveLength(0);
  });

  it("a register conflict surfaces as calm microcopy for the clerk to act on", async () => {
    mockedCreateClient.mockResolvedValue(
      queueMock({
        "rpc.commit_document_identity": {
          error: { message: "register_conflict: admission number already claimed" },
        },
      }) as never,
    );
    expect(
      await commitFromQueue({ documentId: DOC, mode: "new", classLevelId: CLASS_IV }),
    ).toEqual({ ok: false, error: "That admission number is already on the register." });
  });

  // ── Every raise the commit function makes gets actionable copy ─────────────
  // None of these is fixed by retrying, so the generic "Couldn't save. Try
  // again in a moment." left the clerk tapping a button that could never work.
  it("names the field a wall-rejected ungrounded value belongs to, instead of an endless retry", async () => {
    mockedCreateClient.mockResolvedValue(
      queueMock({
        "rpc.commit_document_identity": {
          error: {
            message:
              "ungrounded_commit: field father_name is not grounded and not human-entered",
          },
        },
      }) as never,
    );
    const result = await commitFromQueue({
      documentId: DOC,
      mode: "new",
      classLevelId: CLASS_IV,
    });
    expect(result).toEqual({
      ok: false,
      error: "Check the Father's name — retype it from the form, or clear it, then save.",
    });
  });

  it("still says something actionable if an ungrounded raise names no field", async () => {
    mockedCreateClient.mockResolvedValue(
      queueMock({
        "rpc.commit_document_identity": {
          error: { message: "ungrounded_commit: something unparsed" },
        },
      }) as never,
    );
    const result = await commitFromQueue({
      documentId: DOC,
      mode: "new",
      classLevelId: CLASS_IV,
    });
    expect(result).toEqual({
      ok: false,
      error: "Check the flagged value — retype it from the form, or clear it, then save.",
    });
  });

  it("maps the remaining commit raises to specific copy, never a false success", async () => {
    const cases: [string, string][] = [
      ["missing_name: a new student needs a name", "A student needs a name — fill it in first."],
      [
        "missing_class: a new student needs the Class they join",
        "Choose the Class the child joins first.",
      ],
      ["unknown_class: no such Class in this school", "Choose the Class the child joins first."],
      [
        "invalid_mode: sideways",
        "Something's off with this form. Refresh the page and try again.",
      ],
      [
        "invalid_fields: expected a jsonb object",
        "Something's off with this form. Refresh the page and try again.",
      ],
      ["not_member: the caller holds no staff row in this school", "Sign in again."],
      // `not_found` is raised about the DOCUMENT, not the student — the copy
      // used to send the clerk hunting for a student that was never missing.
      ["not_found: no such document in this school", "That document no longer exists."],
      [
        "stale_resolution: the attach target no longer exists",
        "That student no longer exists — take another look.",
      ],
    ];
    for (const [raise, expected] of cases) {
      mockedCreateClient.mockResolvedValue(
        queueMock({
          "rpc.commit_document_identity": { error: { message: raise } },
        }) as never,
      );
      const result = await commitFromQueue({
        documentId: DOC,
        mode: "new",
        classLevelId: CLASS_IV,
      });
      expect(result, raise).toEqual({ ok: false, error: expected });
    }
  });

  it("no commit raise dead-ends on the generic retry line", async () => {
    // Every raise in commit_document_identity (migration 20260706140000).
    const raises = [
      "not_member: the caller holds no staff row in this school",
      "invalid_mode: sideways",
      "invalid_fields: expected a jsonb object",
      "not_found: no such document in this school",
      "missing_name: a new student needs a name",
      "missing_class: a new student needs the Class they join",
      "stale_resolution: the attach target no longer exists",
      "register_conflict: admission number already claimed in this school",
      "ungrounded_commit: field mother_mobile is not grounded and not human-entered",
    ];
    for (const raise of raises) {
      mockedCreateClient.mockResolvedValue(
        queueMock({
          "rpc.commit_document_identity": { error: { message: raise } },
        }) as never,
      );
      const result = await commitFromQueue({
        documentId: DOC,
        mode: "new",
        classLevelId: CLASS_IV,
      });
      expect(result.ok, raise).toBe(false);
      expect(
        result.ok === false ? result.error : "",
        raise,
      ).not.toBe("Couldn't save. Try again in a moment.");
    }
  });

  it("attach mode requires the student, pre-checks ownership, and passes it through", async () => {
    const rls = queueMock({
      // the owns* pre-check: the target exists in the active school
      "students.select": { data: { division: "primary" } },
      "rpc.commit_document_identity": {
        data: { outcome: "committed", student_id: "stu-9", created: false },
      },
    });
    mockedCreateClient.mockResolvedValue(rls as never);

    expect(await commitFromQueue({ documentId: DOC, mode: "attach" })).toEqual({
      ok: false,
      error: "Pick the student to attach to.",
    });

    const result = await commitFromQueue({ documentId: DOC, mode: "attach", studentId: "stu-9" });
    expect(result).toEqual({ ok: true, studentId: "stu-9" });
    const args = rls.callsFor("rpc.commit_document_identity")[0]!.args[0] as Record<
      string,
      unknown
    >;
    expect(args.p_mode).toBe("attach");
    expect(args.p_student_id).toBe("stu-9");
  });

  it("an already-handled document is a calm error, never a double commit", async () => {
    mockedCreateClient.mockResolvedValue(
      queueMock({
        "documents.select": { data: docRow({ extraction_status: "committed" }) },
      }) as never,
    );
    expect(
      await commitFromQueue({ documentId: DOC, mode: "new", classLevelId: CLASS_IV }),
    ).toEqual({ ok: false, error: "That document was already handled." });
  });

  // ── Fix 1: an emptied doubted field is OMITTED, never resurrected ──────────
  it("a clerk emptying a doubted field omits it — never resurrects it as a confirmed claim", async () => {
    const rls = queueMock();
    mockedCreateClient.mockResolvedValue(rls as never);

    // father_name is the doubted field; the clerk deletes the wrong OCR read.
    const result = await commitFromQueue({
      documentId: DOC,
      mode: "new",
      classLevelId: CLASS_IV,
      fixes: { father_name: "" },
    });
    expect(result).toEqual({ ok: true, studentId: "stu-new" });

    const args = rls.callsFor("rpc.commit_document_identity")[0]!.args[0] as {
      p_fields: Record<string, unknown>;
    };
    // absent entirely — not confirmed, not unconfirmed
    expect(args.p_fields.father_name).toBeUndefined();
    // the untouched clean fields still ride along
    expect(args.p_fields.full_name).toBeDefined();
  });

  // ── The locked ownership rule (2026-07-21): parents confirm personal
  // details, the office confirms the school's own values ─────────────────────
  it("an untouched doubted PARENT field is never minted as the clerk's confirmed claim", async () => {
    // The B3 regression pin: a clerk who merely submits the pre-filled form
    // vouched for nothing. father_name is doubted here AND grounded, so it
    // commits — as the document read it is, never staff/confirmed.
    const rls = queueMock({
      "documents.select": {
        data: docWithFields({ father_name: extractedField("KARTHIK IYER", true) }),
      },
    });
    mockedCreateClient.mockResolvedValue(rls as never);

    const result = await commitFromQueue({ documentId: DOC, mode: "new", classLevelId: CLASS_IV });
    expect(result).toEqual({ ok: true, studentId: "stu-new" });

    const args = rls.callsFor("rpc.commit_document_identity")[0]!.args[0] as {
      p_fields: Record<string, { value: string; source: string; status: string; confidence: number }>;
    };
    expect(args.p_fields.father_name).toMatchObject({
      value: "KARTHIK IYER",
      source: "document",
      status: "unconfirmed",
    });
    expect(args.p_fields.father_name.status).not.toBe("confirmed");
    expect(args.p_fields.full_name).toMatchObject({
      source: "document",
      status: "unconfirmed",
    });
  });

  it("an untouched UNGROUNDED parent field is omitted from the commit entirely", async () => {
    // Nobody vouched for it and it couldn't be traced to the form — the same
    // grounded-only rule the auto-commit path follows, so the DB's
    // ungrounded_commit belt never has to fire. (docRow's father_name is the
    // ungrounded one.)
    const rls = queueMock();
    mockedCreateClient.mockResolvedValue(rls as never);

    const result = await commitFromQueue({ documentId: DOC, mode: "new", classLevelId: CLASS_IV });
    expect(result).toEqual({ ok: true, studentId: "stu-new" });

    const args = rls.callsFor("rpc.commit_document_identity")[0]!.args[0] as {
      p_fields: Record<string, unknown>;
    };
    expect(args.p_fields.father_name).toBeUndefined();
    expect(args.p_fields.full_name).toBeDefined();
  });

  it("keeps an omitted field's doubt OPEN, while the doubts the commit settled resolve", async () => {
    // The value isn't on the record, so the question isn't answered: closing it
    // would drop the value AND the doubt in silence (invariant 7b). It stays
    // open for "committed forms to double-check" — and in Phase 2 it is exactly
    // what the parent gets asked for.
    const rls = queueMock();
    mockedCreateClient.mockResolvedValue(rls as never);

    expect(
      await commitFromQueue({ documentId: DOC, mode: "new", classLevelId: CLASS_IV }),
    ).toEqual({ ok: true, studentId: "stu-new" });

    const args = rls.callsFor("rpc.commit_document_identity")[0]!.args[0] as {
      p_fields: Record<string, unknown>;
    };
    expect(args.p_fields.father_name).toBeUndefined(); // omitted…
    // …so only the document-level doubt is closed; father_name's stays open
    const scoped = rls.callsFor("verification_tasks").find((c) => c.method === "in");
    expect(scoped!.args).toEqual(["id", ["t-doc"]]);
    expect(resolveUpdate(rls)!.args[0]).toMatchObject({
      status: "resolved",
      resolution_action: "added",
    });
  });

  it("closes the doubt on a field the clerk DID type — that one is settled", async () => {
    const rls = queueMock();
    mockedCreateClient.mockResolvedValue(rls as never);

    expect(
      await commitFromQueue({
        documentId: DOC,
        mode: "new",
        classLevelId: CLASS_IV,
        fixes: { father_name: "KARTHIK IYER" },
      }),
    ).toEqual({ ok: true, studentId: "stu-new" });

    const scoped = rls.callsFor("verification_tasks").find((c) => c.method === "in");
    expect(scoped!.args).toEqual(["id", ["t-father", "t-doc"]]);
  });

  it("never closes doubts wholesale when every open one is on an omitted field", async () => {
    // With nothing settled there is nothing to update — an unfiltered update
    // here would close the very doubt this commit deliberately left open.
    const rls = queueMock({
      "verification_tasks.select": { data: [{ id: "t-father", field: "father_name" }] },
    });
    mockedCreateClient.mockResolvedValue(rls as never);

    expect(
      await commitFromQueue({ documentId: DOC, mode: "new", classLevelId: CLASS_IV }),
    ).toEqual({ ok: true, studentId: "stu-new" });
    // no resolve at all (the student pin still runs — that one is harmless)
    expect(resolveUpdate(rls)).toBeUndefined();
  });

  it("a retry on an already-committed document doesn't close the doubts the commit left open", async () => {
    // The clerk pressing "add" twice: the second call lands on the RPC's
    // already-committed no-op, whose crash-recovery sweep must respect the same
    // rule or it closes what the first commit deliberately kept open.
    const rls = queueMock({
      "rpc.commit_document_identity": { data: { outcome: "already_committed" } },
    });
    mockedCreateClient.mockResolvedValue(rls as never);

    expect(
      await commitFromQueue({ documentId: DOC, mode: "new", classLevelId: CLASS_IV }),
    ).toEqual({ ok: false, error: "That document was already handled." });
    const scoped = rls.callsFor("verification_tasks").find((c) => c.method === "in");
    expect(scoped!.args).toEqual(["id", ["t-doc"]]);
  });

  it("pins the surviving doubt to the student the commit just created", async () => {
    // Triage wrote that doubt before the student existed, so it carries a null
    // student_id and no candidates — the review row would have no student to
    // link, under copy telling the clerk to open the student and compare. Phase
    // 2's parent-ask needs the pin too.
    const rls = queueMock();
    mockedCreateClient.mockResolvedValue(rls as never);

    expect(
      await commitFromQueue({ documentId: DOC, mode: "new", classLevelId: CLASS_IV }),
    ).toEqual({ ok: true, studentId: "stu-new" });

    const pins = rls
      .callsFor("verification_tasks")
      .filter((c) => c.method === "update")
      .map((c) => c.args[0]);
    expect(pins).toContainEqual({ student_id: "stu-new" });
    // never overwrites a doubt that already names its student
    const guard = rls.callsFor("verification_tasks").find((c) => c.method === "is");
    expect(guard!.args).toEqual(["student_id", null]);
  });

  it("a failed pin never turns a saved record into an error", async () => {
    // Best-effort, exactly like the auto path: the student IS on the register,
    // so a missing review-row link must not be reported as a failure.
    const rls = queueMock({
      // the pin is the chain carrying `.is`; the resolve is the other one
      "verification_tasks.update": (chain) =>
        chain.some((c) => c.method === "is")
          ? { error: { message: "pin boom" } }
          : { data: [{ id: "t-doc" }] },
    });
    mockedCreateClient.mockResolvedValue(rls as never);

    expect(
      await commitFromQueue({ documentId: DOC, mode: "new", classLevelId: CLASS_IV }),
    ).toEqual({ ok: true, studentId: "stu-new" });
    // the doubts still settled — the pin failure is isolated
    const resolve = rls
      .callsFor("verification_tasks")
      .filter((c) => c.method === "update")
      .map((c) => c.args[0]);
    expect(resolve).toContainEqual(
      expect.objectContaining({ status: "resolved", resolution_action: "added" }),
    );
  });

  it("a stale-card retry never sweeps a residual ungrounded doubt closed", async () => {
    // The document already left 'staged' when we read it, so we can't know what
    // that commit stored. An open ungrounded_field doubt on a committed document
    // can only be one a previous commit deliberately left open — the same
    // "still needs a human, or the parent" set as crop_mismatch. Document-level
    // doubts still settle: the commit answered those.
    const rls = queueMock({
      "documents.select": { data: docRow({ extraction_status: "committed" }) },
    });
    mockedCreateClient.mockResolvedValue(rls as never);

    expect(
      await commitFromQueue({ documentId: DOC, mode: "new", classLevelId: CLASS_IV }),
    ).toEqual({ ok: false, error: "That document was already handled." });

    const excluded = rls
      .callsFor("verification_tasks")
      .filter((c) => c.method === "neq")
      .map((c) => c.args);
    expect(excluded).toEqual([
      ["reason", "crop_mismatch"],
      ["reason", "ungrounded_field"],
    ]);
    // the sweep still runs — the doubts it CAN settle still close
    const update = rls.callsFor("verification_tasks").find((c) => c.method === "update");
    expect(update!.args[0]).toMatchObject({ status: "resolved", resolution_action: "added" });
  });

  it("an unreadable value nobody touched is omitted, not a wall the clerk has to climb", async () => {
    // We don't validate what we don't store: a junk ungrounded read the clerk
    // never touched used to fail isImplausible and block the whole commit,
    // though the value was never going to be written.
    const rls = queueMock({
      "documents.select": { data: docWithFields({ mother_name: extractedField("###", false) }) },
    });
    mockedCreateClient.mockResolvedValue(rls as never);

    const result = await commitFromQueue({ documentId: DOC, mode: "new", classLevelId: CLASS_IV });
    expect(result).toEqual({ ok: true, studentId: "stu-new" });
    const args = rls.callsFor("rpc.commit_document_identity")[0]!.args[0] as {
      p_fields: Record<string, unknown>;
    };
    expect(args.p_fields.mother_name).toBeUndefined();
  });

  it("the admission number IS the clerk's to confirm — a school-assigned value", async () => {
    const rls = queueMock();
    mockedCreateClient.mockResolvedValue(rls as never);

    const result = await commitFromQueue({
      documentId: DOC,
      mode: "new",
      classLevelId: CLASS_IV,
      fixes: { admission_no: "602007" },
    });
    expect(result).toEqual({ ok: true, studentId: "stu-new" });

    const args = rls.callsFor("rpc.commit_document_identity")[0]!.args[0] as {
      p_fields: Record<string, { value: string; source: string; status: string; confidence: number }>;
    };
    expect(args.p_fields.admission_no).toMatchObject({
      value: "602007",
      source: "staff",
      status: "confirmed",
      confidence: 1,
    });
  });

  it("a doubted admission number the clerk reviewed without changing still commits confirmed", async () => {
    const rls = queueMock({
      "verification_tasks.select": { data: [{ id: "t-adm", field: "admission_no" }] },
    });
    mockedCreateClient.mockResolvedValue(rls as never);

    expect(
      await commitFromQueue({ documentId: DOC, mode: "new", classLevelId: CLASS_IV }),
    ).toEqual({ ok: true, studentId: "stu-new" });

    const args = rls.callsFor("rpc.commit_document_identity")[0]!.args[0] as {
      p_fields: Record<string, { value: string; source: string; status: string }>;
    };
    expect(args.p_fields.admission_no).toMatchObject({
      value: "602001",
      source: "staff",
      status: "confirmed",
    });
  });

  // ── The escape hatch: a misread admission number is correctable ────────────
  it("a corrected admission number reaches the register check, not just the claims", async () => {
    // The collision case: the doubts are document-level (a name_contradiction),
    // so the number carries no task of its own — the clerk fixes it anyway and
    // "add as a new student" must go to the register with the CORRECTED number,
    // or it hits the same conflict forever.
    const rls = queueMock({
      "verification_tasks.select": { data: [{ id: "t-doc", field: null }] },
    });
    mockedCreateClient.mockResolvedValue(rls as never);

    const result = await commitFromQueue({
      documentId: DOC,
      mode: "new",
      classLevelId: CLASS_IV,
      fixes: { admission_no: " 602008 " },
    });
    expect(result).toEqual({ ok: true, studentId: "stu-new" });

    const args = rls.callsFor("rpc.commit_document_identity")[0]!.args[0] as {
      p_fields: Record<string, { value: string }>;
      p_admission_normalized: string;
    };
    expect(args.p_admission_normalized).toBe("602008"); // the FIX, normalized
    expect(args.p_fields.admission_no.value).toBe("602008");
  });

  it("clearing the name on a new student is caught before the commit", async () => {
    const rls = queueMock();
    mockedCreateClient.mockResolvedValue(rls as never);
    const result = await commitFromQueue({
      documentId: DOC,
      mode: "new",
      classLevelId: CLASS_IV,
      fixes: { full_name: "   " }, // whitespace-only = explicitly emptied
    });
    expect(result).toEqual({ ok: false, error: "A student needs a name — fill it in first." });
    expect(rls.callsFor("rpc.commit_document_identity")).toHaveLength(0);
  });

  // ── Fix 2: EVERY value entering the commit is validated, fix or original ───
  it("an over-length ORIGINAL value is caught before the commit, not just a fix — naming the field", async () => {
    const rls = queueMock({
      "documents.select": { data: docWithFields({ full_name: extractedField("A".repeat(90)) }) },
    });
    mockedCreateClient.mockResolvedValue(rls as never);
    const result = await commitFromQueue({ documentId: DOC, mode: "new", classLevelId: CLASS_IV });
    // field-named, format-agnostic (compatible with Spec B's stricter isImplausible)
    expect(result).toEqual({ ok: false, error: "Check the Name — it doesn't look right." });
    expect(rls.callsFor("rpc.commit_document_identity")).toHaveLength(0);
  });

  it("a malformed ORIGINAL date of birth is caught before the commit", async () => {
    const rls = queueMock({
      "documents.select": { data: docWithFields({ date_of_birth: extractedField("2017-13-40") }) },
    });
    mockedCreateClient.mockResolvedValue(rls as never);
    const result = await commitFromQueue({ documentId: DOC, mode: "new", classLevelId: CLASS_IV });
    expect(result).toEqual({ ok: false, error: "Enter the date of birth as YYYY-MM-DD." });
    expect(rls.callsFor("rpc.commit_document_identity")).toHaveLength(0);
  });

  // ── Fix 4: task resolution is crash-recoverable ───────────────────────────
  it("a task-resolution failure after a good commit surfaces a calm retry, not a false success", async () => {
    const rls = queueMock({ "verification_tasks.update": { error: { message: "boom" } } });
    mockedCreateClient.mockResolvedValue(rls as never);
    const result = await commitFromQueue({ documentId: DOC, mode: "new", classLevelId: CLASS_IV });
    expect(result).toEqual({
      ok: false,
      error: "Saved, but a check didn't close. Try it again in a moment.",
    });
    // the commit DID land, so the view must still revalidate (review finding 1)
    expect(mockRevalidatePath).toHaveBeenCalled();
  });

  it("a retry on an already-committed document (RPC no-op) cleans its orphaned tasks and revalidates", async () => {
    const rls = queueMock({
      "rpc.commit_document_identity": { data: { outcome: "already_committed" } },
    });
    mockedCreateClient.mockResolvedValue(rls as never);
    const result = await commitFromQueue({ documentId: DOC, mode: "new", classLevelId: CLASS_IV });
    expect(result).toEqual({ ok: false, error: "That document was already handled." });
    const update = rls.callsFor("verification_tasks").find((c) => c.method === "update");
    expect(update!.args[0]).toMatchObject({ status: "resolved", resolution_action: "added" });
    // a post-commit crop_mismatch must NOT be swept up by the doc-level cleanup
    // (review finding 3) — only resolveReviewedTask closes those
    const neq = rls.callsFor("verification_tasks").find((c) => c.method === "neq");
    expect(neq!.args).toEqual(["reason", "crop_mismatch"]);
    // the stale card must clear (review finding 1)
    expect(mockRevalidatePath).toHaveBeenCalled();
  });

  it("a retry on a document that already left 'staged' cleans its orphaned tasks and revalidates", async () => {
    const rls = queueMock({
      "documents.select": { data: docRow({ extraction_status: "committed" }) },
    });
    mockedCreateClient.mockResolvedValue(rls as never);
    const result = await commitFromQueue({ documentId: DOC, mode: "new", classLevelId: CLASS_IV });
    expect(result).toEqual({ ok: false, error: "That document was already handled." });
    const update = rls.callsFor("verification_tasks").find((c) => c.method === "update");
    expect(update!.args[0]).toMatchObject({ status: "resolved", resolution_action: "added" });
    expect(mockRevalidatePath).toHaveBeenCalled();
  });
});

describe("rejectFromQueue", () => {
  it("flips staged → rejected, resolves the doubts, keeps the evidence", async () => {
    const rls = queueMock();
    mockedCreateClient.mockResolvedValue(rls as never);

    expect(await rejectFromQueue({ documentId: DOC })).toEqual({ ok: true });

    const flip = rls.callsFor("documents").find((c) => c.method === "update");
    expect(flip!.args[0]).toEqual({ extraction_status: "rejected" });
    const update = rls.callsFor("verification_tasks").find((c) => c.method === "update");
    expect(update!.args[0]).toMatchObject({ resolution_action: "rejected" });
  });

  it("still settles every doubt, ungrounded ones included", async () => {
    // Setting the form aside genuinely answers everything — the residual-doubt
    // exclusion is for stale COMMIT retries only.
    const rls = queueMock();
    mockedCreateClient.mockResolvedValue(rls as never);

    expect(await rejectFromQueue({ documentId: DOC })).toEqual({ ok: true });
    const excluded = rls
      .callsFor("verification_tasks")
      .filter((c) => c.method === "neq")
      .map((c) => c.args);
    expect(excluded).toEqual([["reason", "crop_mismatch"]]);
  });

  it("a document that already left 'staged' is reported, not silently re-flipped", async () => {
    mockedCreateClient.mockResolvedValue(
      queueMock({ "documents.update": { data: [] } }) as never,
    );
    expect(await rejectFromQueue({ documentId: DOC })).toEqual({
      ok: false,
      error: "That document was already handled.",
    });
  });

  it("a task-resolution failure after the flip surfaces a calm retry (Fix 4)", async () => {
    const rls = queueMock({ "verification_tasks.update": { error: { message: "boom" } } });
    mockedCreateClient.mockResolvedValue(rls as never);
    expect(await rejectFromQueue({ documentId: DOC })).toEqual({
      ok: false,
      error: "Rejected, but a check didn't close. Try again in a moment.",
    });
  });

  it("a reject retry after a crash still resolves the orphaned tasks (Fix 4)", async () => {
    const rls = queueMock({ "documents.update": { data: [] } });
    mockedCreateClient.mockResolvedValue(rls as never);
    expect(await rejectFromQueue({ documentId: DOC })).toEqual({
      ok: false,
      error: "That document was already handled.",
    });
    const update = rls.callsFor("verification_tasks").find((c) => c.method === "update");
    expect(update!.args[0]).toMatchObject({ status: "resolved", resolution_action: "rejected" });
  });
});

describe("resolveReviewedTask — closing a committed-document doubt", () => {
  it("only the office (and principal) can mark a task reviewed", async () => {
    mockRequireRole.mockResolvedValue(false);
    mockedCreateClient.mockResolvedValue(queueMock() as never);
    expect(await resolveReviewedTask({ taskId: "t7" })).toEqual({
      ok: false,
      error: "Only the office can do this.",
    });
  });

  it("marks one open task reviewed under the clerk's name and records the event", async () => {
    const rls = queueMock({
      "verification_tasks.update": { data: [{ id: "t7", document_id: "d9" }] },
    });
    mockedCreateClient.mockResolvedValue(rls as never);

    expect(await resolveReviewedTask({ taskId: "t7" })).toEqual({ ok: true });

    const update = rls.callsFor("verification_tasks").find((c) => c.method === "update");
    expect(update!.args[0]).toMatchObject({
      status: "resolved",
      resolved_by: STAFF,
      resolution_action: "reviewed",
    });
    const event = rls.callsFor("events").find((c) => c.method === "insert");
    expect((event!.args[0] as { action: string }).action).toBe("verification_task.resolved");
  });

  it("a task already resolved is a calm already-handled, never a false success", async () => {
    const rls = queueMock({ "verification_tasks.update": { data: [] } });
    mockedCreateClient.mockResolvedValue(rls as never);
    expect(await resolveReviewedTask({ taskId: "t7" })).toEqual({
      ok: false,
      error: "That check was already handled.",
    });
    // nothing to record when nothing changed
    expect(rls.callsFor("events").filter((c) => c.method === "insert")).toHaveLength(0);
  });
});

describe("rerunCheck — the unfinished-list recovery", () => {
  it("re-runs resolve then triage as the clerk and reports the outcome", async () => {
    mockedCreateClient.mockResolvedValue(queueMock() as never);
    mockResolveDocument.mockResolvedValue({ ok: true, outcome: "no_match" });
    mockRunTriage.mockResolvedValue({ ok: true, outcome: "committed", studentId: "s" });

    expect(await rerunCheck({ documentId: DOC })).toEqual({ ok: true, outcome: "committed" });
    expect(mockResolveDocument).toHaveBeenCalledWith(DOC);
    expect(mockRunTriage).toHaveBeenCalledWith(DOC);
  });

  it("a still-failing check stays calm and retryable", async () => {
    mockedCreateClient.mockResolvedValue(queueMock() as never);
    mockResolveDocument.mockResolvedValue({ ok: true, outcome: "no_match" });
    mockRunTriage.mockResolvedValue({ ok: false, reason: "triage-failed" });
    expect(await rerunCheck({ documentId: DOC })).toEqual({
      ok: false,
      error: "Couldn't finish the check. Try again in a moment.",
    });
  });

  it("a throw out of triage never escapes as a failed action on a saved record", async () => {
    // The throw can land AFTER triage's commit rpc has already put the student
    // on the register. Letting it escape would throw the server action — the
    // clerk sees a failure for a record that IS saved, and the button sticks.
    mockedCreateClient.mockResolvedValue(queueMock() as never);
    mockResolveDocument.mockResolvedValue({ ok: true, outcome: "no_match" });
    mockRunTriage.mockRejectedValue(new Error("post-commit boom"));

    await expect(rerunCheck({ documentId: DOC })).resolves.toEqual({
      ok: true,
      outcome: "saved",
    });
    // the register may well have changed — the list must refresh
    expect(mockRevalidatePath).toHaveBeenCalled();
  });
});

// ---- Documents Rahat couldn't read (issue #107) ------------------------------

function unreadMock(doc: Record<string, unknown>, responses: MockResponses = {}) {
  return queueMock({
    "documents.select": { data: docRow({ extraction: null, ...doc }) },
    ...responses,
  });
}

function eventActions(rls: ReturnType<typeof queueMock>) {
  return rls
    .callsFor("events")
    .filter((c) => c.method === "insert")
    .map((c) => (c.args[0] as { action: string }).action);
}

describe("retryReading — Try again restarts from the step that failed", () => {
  it("an unread page is read, then its details, then checked against the register", async () => {
    const rls = unreadMock({ extraction_status: "pending", doc_type: null });
    mockedCreateClient.mockResolvedValue(rls as never);
    mockExtractDocument.mockResolvedValue({ ok: true });
    mockExtractFields.mockResolvedValue({ ok: true, documentType: "admission_form" });
    mockResolveDocument.mockResolvedValue({ ok: true, outcome: "no_match" });
    mockRunTriage.mockResolvedValue({ ok: true, outcome: "committed", studentId: "s" });

    expect(await retryReading({ documentId: DOC })).toEqual({ ok: true, outcome: "committed" });
    expect(mockExtractDocument).toHaveBeenCalledWith(DOC);
    expect(mockExtractFields).toHaveBeenCalledWith(DOC);
    expect(mockRunTriage).toHaveBeenCalledWith(DOC);
    expect(eventActions(rls)).toContain("document.read_retried");
  });

  it("a page that still can't be read says so, and goes no further", async () => {
    mockedCreateClient.mockResolvedValue(unreadMock({ extraction_status: "pending", doc_type: null }) as never);
    mockExtractDocument.mockResolvedValue({ ok: false, reason: "ocr-failed" });

    expect(await retryReading({ documentId: DOC })).toEqual({
      ok: false,
      error: "Still couldn't read it. Try again later, or photograph the page again.",
    });
    expect(mockExtractFields).not.toHaveBeenCalled();
    expect(mockRevalidatePath).toHaveBeenCalled();
  });

  it("unread details skip the page and read only the details", async () => {
    mockedCreateClient.mockResolvedValue(unreadMock({ extraction_status: "extracted", doc_type: null }) as never);
    mockExtractFields.mockResolvedValue({ ok: true, documentType: "other" });

    expect(await retryReading({ documentId: DOC })).toEqual({ ok: true, outcome: "not-a-form" });
    expect(mockExtractDocument).not.toHaveBeenCalled();
    // Not a form: no register check.
    expect(mockResolveDocument).not.toHaveBeenCalled();
  });

  it("details that still can't be read say so", async () => {
    mockedCreateClient.mockResolvedValue(unreadMock({ extraction_status: "extracted", doc_type: null }) as never);
    mockExtractFields.mockResolvedValue({ ok: false, reason: "extract-failed" });

    expect(await retryReading({ documentId: DOC })).toEqual({
      ok: false,
      error: "Rahat read the page, but still couldn't read the details. Try again later.",
    });
  });

  it("a document judged not to be a form steps back one stage, only from exactly that state", async () => {
    const rls = unreadMock({ extraction_status: "staged", doc_type: null });
    mockedCreateClient.mockResolvedValue(rls as never);
    mockExtractFields.mockResolvedValue({ ok: true, documentType: "id_card_form" });
    mockResolveDocument.mockResolvedValue({ ok: true, outcome: "no_match" });
    mockRunTriage.mockResolvedValue({ ok: true, outcome: "queued" });

    expect(await retryReading({ documentId: DOC })).toEqual({ ok: true, outcome: "queued" });
    const docCalls = rls.callsFor("documents");
    const update = docCalls.find((c) => c.method === "update");
    expect(update?.args[0]).toEqual({ extraction_status: "extracted" });
    expect(docCalls).toContainEqual(expect.objectContaining({ method: "eq", args: ["extraction_status", "staged"] }));
    expect(docCalls).toContainEqual(expect.objectContaining({ method: "is", args: ["doc_type", null] }));
    expect(mockExtractDocument).not.toHaveBeenCalled();
  });

  it("is a calm 'already handled' when someone else moved the document first", async () => {
    mockedCreateClient.mockResolvedValue(
      unreadMock({ extraction_status: "staged", doc_type: null }, { "documents.update": { data: [] } }) as never,
    );
    expect(await retryReading({ documentId: DOC })).toEqual({ ok: false, error: "That document was already handled." });
    expect(mockExtractFields).not.toHaveBeenCalled();
  });

  it("does nothing for a document that was read and handled", async () => {
    mockedCreateClient.mockResolvedValue(unreadMock({ extraction_status: "committed", doc_type: "admission_form" }) as never);
    expect(await retryReading({ documentId: DOC })).toEqual({ ok: false, error: "That document was already handled." });
    expect(mockExtractDocument).not.toHaveBeenCalled();
    expect(mockExtractFields).not.toHaveBeenCalled();
  });

  it("reads the type back when a concurrent run finished the details first", async () => {
    const rls = unreadMock(
      { extraction_status: "extracted", doc_type: null },
      {
        // The gate's select reads the whole row; the read-back asks for doc_type alone.
        "documents.select": (chain) =>
          chain.some((c) => c.method === "select" && c.args[0] === "doc_type")
            ? { data: { doc_type: "admission_form" } }
            : { data: docRow({ extraction: null, extraction_status: "extracted", doc_type: null }) },
      },
    );
    mockedCreateClient.mockResolvedValue(rls as never);
    mockExtractFields.mockResolvedValue({ ok: true, alreadyDone: true });
    mockResolveDocument.mockResolvedValue({ ok: true, outcome: "no_match" });
    mockRunTriage.mockResolvedValue({ ok: true, outcome: "attached" });

    expect(await retryReading({ documentId: DOC })).toEqual({ ok: true, outcome: "attached" });
  });

  it("is for the office and the principal only", async () => {
    mockRequireRole.mockResolvedValue(false);
    mockedCreateClient.mockResolvedValue(unreadMock({ extraction_status: "pending", doc_type: null }) as never);
    expect(await retryReading({ documentId: DOC })).toEqual({ ok: false, error: "Only the office can do this." });
    expect(mockExtractDocument).not.toHaveBeenCalled();
  });
});

describe("keepOnFile — a document that is not a form leaves the list", () => {
  it("marks it reviewed, only from staged with no type, and records who did", async () => {
    const rls = unreadMock({ extraction_status: "staged", doc_type: null });
    mockedCreateClient.mockResolvedValue(rls as never);

    expect(await keepOnFile({ documentId: DOC })).toEqual({ ok: true });
    const docCalls = rls.callsFor("documents");
    expect(docCalls.find((c) => c.method === "update")?.args[0]).toEqual({ extraction_status: "reviewed" });
    expect(docCalls).toContainEqual(expect.objectContaining({ method: "eq", args: ["extraction_status", "staged"] }));
    expect(docCalls).toContainEqual(expect.objectContaining({ method: "is", args: ["doc_type", null] }));
    expect(eventActions(rls)).toContain("document.kept_on_file");
  });

  it("is a calm 'already handled' when the document already moved on", async () => {
    mockedCreateClient.mockResolvedValue(
      unreadMock({ extraction_status: "staged", doc_type: null }, { "documents.update": { data: [] } }) as never,
    );
    expect(await keepOnFile({ documentId: DOC })).toEqual({ ok: false, error: "That document was already handled." });
  });
});

describe("a failed read of who is asking (issue #33)", () => {
  it("answers 'try again', never 'sign in again' or 'only the office'", async () => {
    mockedCreateClient.mockResolvedValue(queueMock() as never);
    mockRequireRole.mockRejectedValue(new Error("Supabase read failed: connection refused"));
    for (const run of [
      () => retryReading({ documentId: DOC }),
      () => rerunCheck({ documentId: DOC }),
      () => rejectFromQueue({ documentId: DOC }),
    ]) {
      expect(await run()).toEqual({ ok: false, error: "Couldn't reach Rahat just now. Try again." });
    }
    expect(mockExtractDocument).not.toHaveBeenCalled();
  });
});
