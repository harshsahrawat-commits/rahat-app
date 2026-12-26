import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type CallRecord, type MockResponses } from "@/lib/test-utils/supabase-mock";

/**
 * The kinds actions with Supabase, the admin gate and the model mocked. The
 * database's own rules (only the admin writes, the codes are checked, one
 * admin kind) are proven in the RLS suite; here: the checks that come first,
 * that a proposal is stored as a draft and never as a grant, that the model's
 * answer is checked code by code and admin-only codes are dropped, that the
 * Admin kind cannot be changed, that every other kind's ticks and reach
 * change, Rahat's defaults included, and go back to Rahat's with one action
 * (#64), and how refusals are put into words.
 */

const { mockGateAdmin, mockRevalidatePath, mockRecordEvent, mockParse } = vi.hoisted(() => ({
  mockGateAdmin: vi.fn(),
  mockRevalidatePath: vi.fn(),
  mockRecordEvent: vi.fn(),
  mockParse: vi.fn(),
}));
vi.mock("@/app/[school]/admin/action-gate", () => ({ gateAdmin: mockGateAdmin }));
vi.mock("next/cache", () => ({ revalidatePath: mockRevalidatePath }));
vi.mock("@/lib/events", () => ({ recordEvent: mockRecordEvent }));
vi.mock("@anthropic-ai/sdk", () => {
  class APIError extends Error {}
  class AnthropicError extends Error {}
  class RateLimitError extends APIError {}
  class Anthropic {
    static APIError = APIError;
    static RateLimitError = RateLimitError;
    messages = { parse: mockParse };
  }
  return { default: Anthropic, AnthropicError };
});

import { approveKind, proposeKind, resetKindToDefault, retireKind, updateKind } from "./setup-kinds";

const SCHOOL = "school-1";
const STAFF = "staff-admin";
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const PROPOSAL = id(1);
const KIND = id(2);
const draft = { name: "Bus conductor", description: "Looks after the buses and needs to know which children ride which route." };

function setup(responses: MockResponses = {}) {
  const supabase = createMockSupabase({ user: { id: "admin-user" }, responses });
  mockGateAdmin.mockResolvedValue({ ok: true, actor: { supabase, schoolId: SCHOOL, slug: "sunrise", staffId: STAFF } });
  return supabase;
}

function callsOf(supabase: ReturnType<typeof setup>, table: string, method: string): CallRecord[] {
  return supabase.callsFor(table).filter((c) => c.method === method);
}

const key = process.env.ANTHROPIC_API_KEY;

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  process.env.ANTHROPIC_API_KEY = "sk-test";
});

afterEachRestore();
function afterEachRestore() {
  // Keep the caller's environment.
  if (key === undefined) process.env.ANTHROPIC_API_KEY = "sk-test";
}

describe("proposeKind", () => {
  it("checks the name and the description first", async () => {
    setup();
    expect(await proposeKind("sunrise", { ...draft, name: "" })).toMatchObject({ ok: false, field: "name" });
    expect(await proposeKind("sunrise", { ...draft, description: " " })).toMatchObject({ ok: false, field: "description" });
    expect(await proposeKind("sunrise", { ...draft, description: "x".repeat(601) })).toMatchObject({ ok: false, field: "description" });
    expect(mockGateAdmin).not.toHaveBeenCalled();
  });

  it("asks the model, keeps only real codes, drops admin-only ones, and stores the proposal as pending", async () => {
    const supabase = setup({ "staff_kind_proposals.insert": { data: { id: PROPOSAL } } });
    mockParse.mockResolvedValue({
      parsed_output: {
        codes: [
          { code: "transport.manage", reason: "to keep the routes" },
          { code: "staff.manage", reason: "sneaky" },
          { code: "pupils.details", reason: "to know the children" },
          { code: "fees.everything", reason: "made up" },
        ],
      },
    });
    const result = await proposeKind("sunrise", draft);
    expect(result).toEqual({
      ok: true,
      proposalId: PROPOSAL,
      codes: ["pupils.details", "transport.manage"],
      reasons: { "pupils.details": "to know the children", "transport.manage": "to keep the routes" },
      aiUsed: true,
    });
    const prompt = mockParse.mock.calls[0]![0] as { messages: { content: string }[]; system: string };
    expect(prompt.messages[0]!.content).toContain("Bus conductor");
    expect(prompt.messages[0]!.content).not.toContain("staff.manage");
    expect(callsOf(supabase, "staff_kind_proposals", "insert")[0]!.args[0]).toMatchObject({
      school_id: SCHOOL,
      name: "Bus conductor",
      proposed_codes: ["pupils.details", "transport.manage"],
      proposed_by: STAFF,
    });
    expect(callsOf(supabase, "staff_kinds", "insert")).toHaveLength(0);
    expect(mockRecordEvent.mock.calls[0]![1]).toMatchObject({ action: "staff_kind.proposed", payload: { ai_used: true } });
  });

  it("still stores an empty proposal when the model is unavailable or fails, and says so", async () => {
    delete process.env.ANTHROPIC_API_KEY;
    setup({ "staff_kind_proposals.insert": { data: { id: PROPOSAL } } });
    expect(await proposeKind("sunrise", draft)).toEqual({ ok: true, proposalId: PROPOSAL, codes: [], reasons: {}, aiUsed: false });
    expect(mockParse).not.toHaveBeenCalled();

    process.env.ANTHROPIC_API_KEY = "sk-test";
    setup({ "staff_kind_proposals.insert": { data: { id: PROPOSAL } } });
    mockParse.mockRejectedValue(new Error("network"));
    expect(await proposeKind("sunrise", draft)).toMatchObject({ ok: true, codes: [], aiUsed: false });
  });
});

describe("approveKind", () => {
  it("refuses admin-only or unknown codes before writing", async () => {
    const supabase = setup();
    expect(await approveKind("sunrise", { proposalId: null, ...draft, codes: ["staff.manage"] })).toEqual({
      ok: false,
      error: "School set-up and managing staff stay with the Admin.",
      field: "codes",
    });
    expect(await approveKind("sunrise", { proposalId: null, ...draft, codes: ["nope"] })).toMatchObject({ ok: false, field: "codes" });
    expect(supabase.calls).toHaveLength(0);
  });

  it("makes the kind with the ticked codes, records the decision on the proposal, and the ledger", async () => {
    const supabase = setup({
      "staff_kinds.insert": { data: { id: KIND } },
      "staff_kind_proposals.update": { data: [{ id: PROPOSAL }] },
    });
    expect(
      await approveKind("sunrise", { proposalId: PROPOSAL, ...draft, codes: ["transport.manage", "pupils.details"] }),
    ).toEqual({ ok: true, id: KIND });
    expect(callsOf(supabase, "staff_kinds", "insert")[0]!.args[0]).toEqual({
      school_id: SCHOOL,
      name: "Bus conductor",
      description: draft.description,
      codes: ["pupils.details", "transport.manage"],
      reach: "school",
      base_role: "custom",
      status: "active",
      created_by: STAFF,
      approved_by: STAFF,
    });
    expect(callsOf(supabase, "staff_kind_proposals", "update")[0]!.args[0]).toMatchObject({
      kind_id: KIND,
      decided_codes: ["pupils.details", "transport.manage"],
      decision: "approved",
      decided_by: STAFF,
    });
    expect(mockRecordEvent.mock.calls[0]![1]).toMatchObject({ action: "staff_kind.created", entityId: KIND });
    expect(mockRevalidatePath).toHaveBeenCalledWith("/[school]", "layout");
  });

  it("says when the name is taken", async () => {
    setup({ "staff_kinds.insert": { error: { code: "23505" } } });
    expect(await approveKind("sunrise", { proposalId: null, ...draft, codes: [] })).toEqual({
      ok: false,
      error: "Your school already has a kind with that name.",
      field: "name",
    });
  });
});

describe("updateKind and retireKind", () => {
  it("never changes or retires the Admin kind", async () => {
    setup({ "staff_kinds.select": { data: { id: KIND, built_in_key: "admin", no_sign_in: false } } });
    expect(await updateKind("sunrise", KIND, { ...draft, codes: ["marks.see_published"] })).toEqual({
      ok: false,
      error: "The Admin kind cannot be changed or retired.",
    });
    expect(await retireKind("sunrise", KIND)).toEqual({ ok: false, error: "The Admin kind cannot be changed or retired." });
  });

  it("changes the bundle of one of the school's own kinds and records the new version", async () => {
    const supabase = setup({
      "staff_kinds.select": { data: { id: KIND, built_in_key: null, no_sign_in: false, codes: ["pupils.details"] } },
      "staff_kinds.update": { data: [{ id: KIND, version: 2 }] },
    });
    expect(await updateKind("sunrise", KIND, { ...draft, codes: ["transport.manage", "pupils.details"] })).toEqual({ ok: true, id: KIND });
    expect(callsOf(supabase, "staff_kinds", "update")[0]!.args[0]).toMatchObject({ codes: ["pupils.details", "transport.manage"] });
    expect(mockRecordEvent.mock.calls[0]![1]).toMatchObject({ action: "staff_kind.updated", payload: { version: 2 } });
  });

  it("refuses codes on a kind that cannot sign in", async () => {
    setup({ "staff_kinds.select": { data: { id: KIND, built_in_key: "support", no_sign_in: true, codes: [] } } });
    expect(await updateKind("sunrise", KIND, { ...draft, codes: ["pupils.details"] })).toMatchObject({ ok: false, field: "codes" });
  });
});

describe("each kind of staff can have its own notice days (Harsh, 5 December 2026, audit F-153)", () => {
  const teachers = { id: KIND, built_in_key: "teacher", no_sign_in: false };

  it("the admin gives the teachers' kind 60 days' notice, and it is saved and recorded with the kind", async () => {
    const supabase = setup({
      "staff_kinds.select": { data: teachers },
      "staff_kinds.update": { data: [{ id: KIND, version: 4 }] },
    });
    expect(await updateKind("sunrise", KIND, { ...draft, codes: ["pupils.details"], noticeDays: " 60 " })).toEqual({ ok: true, id: KIND });
    expect(callsOf(supabase, "staff_kinds", "update")[0]!.args[0]).toMatchObject({ notice_days: 60 });
    expect(mockRecordEvent.mock.calls[0]![1]).toMatchObject({ action: "staff_kind.updated", payload: { notice_days: 60 } });
  });

  it("an empty box puts the kind back on the school's notice", async () => {
    const supabase = setup({
      "staff_kinds.select": { data: teachers },
      "staff_kinds.update": { data: [{ id: KIND, version: 4 }] },
    });
    expect(await updateKind("sunrise", KIND, { ...draft, codes: ["pupils.details"], noticeDays: "" })).toEqual({ ok: true, id: KIND });
    expect(callsOf(supabase, "staff_kinds", "update")[0]!.args[0]).toMatchObject({ notice_days: null });
  });

  it("0 days is a number of its own, not the school's", async () => {
    const supabase = setup({
      "staff_kinds.select": { data: teachers },
      "staff_kinds.update": { data: [{ id: KIND, version: 4 }] },
    });
    expect(await updateKind("sunrise", KIND, { ...draft, codes: ["pupils.details"], noticeDays: "0" })).toEqual({ ok: true, id: KIND });
    expect(callsOf(supabase, "staff_kinds", "update")[0]!.args[0]).toMatchObject({ notice_days: 0 });
  });

  it("refuses 181 days, half a day or words, beside the box, and writes nothing", async () => {
    for (const typed of ["181", "2.5", "two months", "-1"]) {
      const supabase = setup({ "staff_kinds.select": { data: teachers } });
      expect(await updateKind("sunrise", KIND, { ...draft, codes: ["pupils.details"], noticeDays: typed })).toEqual({
        ok: false,
        error: "A kind's notice is a whole number of days from 0 to 180. Leave it empty for the school's notice.",
        field: "noticeDays",
      });
      expect(supabase.calls).toHaveLength(0);
    }
  });

  it("a change made without the box, as the Rahat bar's, leaves the kind's notice days as they are", async () => {
    const supabase = setup({
      "staff_kinds.select": { data: teachers },
      "staff_kinds.update": { data: [{ id: KIND, version: 4 }] },
    });
    expect(await updateKind("sunrise", KIND, { ...draft, codes: ["pupils.details"] })).toEqual({ ok: true, id: KIND });
    expect(callsOf(supabase, "staff_kinds", "update")[0]!.args[0]).not.toHaveProperty("notice_days");
    expect(mockRecordEvent.mock.calls[0]![1].payload).not.toHaveProperty("notice_days");
  });
});

describe("the ticks of Rahat's default kinds (#64)", () => {
  const office = { id: KIND, built_in_key: "office", no_sign_in: false };

  it("change like any kind's, with their reach, and the new version is recorded", async () => {
    const supabase = setup({
      "staff_kinds.select": { data: office },
      "staff_kinds.update": { data: [{ id: KIND, version: 3 }] },
    });
    expect(
      await updateKind("sunrise", KIND, { ...draft, codes: ["pupils.details", "attendance.see"], reach: "own" }),
    ).toEqual({ ok: true, id: KIND });
    expect(callsOf(supabase, "staff_kinds", "update")[0]!.args[0]).toEqual({
      name: "Bus conductor",
      description: draft.description,
      codes: ["pupils.details", "attendance.see"],
      reach: "own",
      approved_by: STAFF,
    });
    expect(mockRecordEvent.mock.calls[0]![1]).toMatchObject({ action: "staff_kind.updated", payload: { reach: "own", version: 3 } });
  });

  it("refuses to keep fees, transport or the library on a kind that reaches only its own children, and says what to change", async () => {
    for (const [code, sentence] of [
      ["transport.manage", "Keep routes, vehicles and which children ride which service."],
      ["fees.manage", "Keep fee schedules, charges and payments."],
      ["library.manage", "Keep the library's books and loans."],
    ]) {
      const refusal = {
        ok: false,
        error: `"${sentence}" is for a kind that reaches every child. Choose "Every child in the school", or untick it.`,
        field: "codes",
      };
      const supabase = setup({ "staff_kinds.select": { data: office } });
      expect(await updateKind("sunrise", KIND, { ...draft, codes: ["pupils.details", code!], reach: "own" })).toEqual(refusal);
      expect(await approveKind("sunrise", { proposalId: null, ...draft, codes: [code!], reach: "own" })).toEqual(refusal);
      expect(supabase.calls).toHaveLength(0);
    }
  });

  it("refuses a reach that is neither, and writes nothing", async () => {
    const supabase = setup({ "staff_kinds.select": { data: office } });
    expect(await updateKind("sunrise", KIND, { ...draft, codes: [], reach: "everyone" })).toMatchObject({ ok: false, field: "codes" });
    expect(supabase.calls).toHaveLength(0);
  });

  it("go back to Rahat's ticks and reach, keeping the school's name for them", async () => {
    const supabase = setup({
      "staff_kinds.select": { data: { id: KIND, built_in_key: "teacher" } },
      "staff_kinds.update": { data: [{ id: KIND, version: 5 }] },
    });
    expect(await resetKindToDefault("sunrise", KIND)).toEqual({ ok: true, id: KIND });
    expect(callsOf(supabase, "staff_kinds", "update")[0]!.args[0]).toEqual({
      codes: [
        "pupils.details",
        "pupils.family",
        "attendance.mark",
        "attendance.see",
        "marks.enter",
        "health.see",
        "remarks.write",
        "notices.send",
        "documents.capture",
      ],
      reach: "own",
      approved_by: STAFF,
    });
    expect(mockRecordEvent.mock.calls[0]![1]).toMatchObject({ action: "staff_kind.reset", payload: { version: 5 } });
  });

  it("only Rahat's own kinds go back, and never the Admin", async () => {
    setup({ "staff_kinds.select": { data: { id: KIND, built_in_key: null } } });
    expect(await resetKindToDefault("sunrise", KIND)).toEqual({ ok: false, error: "Only Rahat's own kinds have a default to go back to." });
    setup({ "staff_kinds.select": { data: { id: KIND, built_in_key: "admin" } } });
    expect(await resetKindToDefault("sunrise", KIND)).toEqual({ ok: false, error: "The Admin kind cannot be changed or retired." });
    expect(await resetKindToDefault("sunrise", "not-an-id")).toEqual({ ok: false, error: "That is no longer there. Reload the page." });
  });
});
