import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type CallRecord, type MockResponses } from "@/lib/test-utils/supabase-mock";

/**
 * The kinds actions with Supabase, the admin gate and the model mocked. The
 * database's own rules (only the admin writes, the codes are checked, one
 * admin kind) are proven in the RLS suite; here: the checks that come first,
 * that a proposal is stored as a draft and never as a grant, that the model's
 * answer is checked code by code and admin-only codes are dropped, that the
 * Admin kind cannot be changed, that the ticks of Rahat's other default kinds
 * are kept as they are for now (#186), and how refusals are put into words.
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

import { approveKind, proposeKind, retireKind, updateKind } from "./setup-kinds";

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
          { code: "pupils.read_names", reason: "to know the children" },
          { code: "fees.everything", reason: "made up" },
        ],
      },
    });
    const result = await proposeKind("sunrise", draft);
    expect(result).toEqual({
      ok: true,
      proposalId: PROPOSAL,
      codes: ["pupils.read_names", "transport.manage"],
      reasons: { "pupils.read_names": "to know the children", "transport.manage": "to keep the routes" },
      aiUsed: true,
    });
    const prompt = mockParse.mock.calls[0]![0] as { messages: { content: string }[]; system: string };
    expect(prompt.messages[0]!.content).toContain("Bus conductor");
    expect(prompt.messages[0]!.content).not.toContain("staff.manage");
    expect(callsOf(supabase, "staff_kind_proposals", "insert")[0]!.args[0]).toMatchObject({
      school_id: SCHOOL,
      name: "Bus conductor",
      proposed_codes: ["pupils.read_names", "transport.manage"],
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
      await approveKind("sunrise", { proposalId: PROPOSAL, ...draft, codes: ["transport.manage", "pupils.read_names"] }),
    ).toEqual({ ok: true, id: KIND });
    expect(callsOf(supabase, "staff_kinds", "insert")[0]!.args[0]).toEqual({
      school_id: SCHOOL,
      name: "Bus conductor",
      description: draft.description,
      codes: ["pupils.read_names", "transport.manage"],
      base_role: "custom",
      status: "active",
      created_by: STAFF,
      approved_by: STAFF,
    });
    expect(callsOf(supabase, "staff_kind_proposals", "update")[0]!.args[0]).toMatchObject({
      kind_id: KIND,
      decided_codes: ["pupils.read_names", "transport.manage"],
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
    expect(await updateKind("sunrise", KIND, { ...draft, codes: ["marks.all"] })).toEqual({
      ok: false,
      error: "The Admin kind cannot be changed or retired.",
    });
    expect(await retireKind("sunrise", KIND)).toEqual({ ok: false, error: "The Admin kind cannot be changed or retired." });
  });

  it("changes the bundle of one of the school's own kinds and records the new version", async () => {
    const supabase = setup({
      "staff_kinds.select": { data: { id: KIND, built_in_key: null, no_sign_in: false, codes: ["pupils.read_names"] } },
      "staff_kinds.update": { data: [{ id: KIND, version: 2 }] },
    });
    expect(await updateKind("sunrise", KIND, { ...draft, codes: ["transport.manage", "pupils.read_names"] })).toEqual({ ok: true, id: KIND });
    expect(callsOf(supabase, "staff_kinds", "update")[0]!.args[0]).toMatchObject({ codes: ["pupils.read_names", "transport.manage"] });
    expect(mockRecordEvent.mock.calls[0]![1]).toMatchObject({ action: "staff_kind.updated", payload: { version: 2 } });
  });

  it("refuses codes on a kind that cannot sign in", async () => {
    setup({ "staff_kinds.select": { data: { id: KIND, built_in_key: "support", no_sign_in: true, codes: [] } } });
    expect(await updateKind("sunrise", KIND, { ...draft, codes: ["pupils.read_names"] })).toMatchObject({ ok: false, field: "codes" });
  });
});

describe("the ticks of Rahat's default kinds (#186)", () => {
  // The Office kind as the database seeds it, in the seed's order.
  const OFFICE = ["pupils.read_names", "pupils.read_details", "pupils.write_details", "attendance.all", "documents.capture", "tasks.review"];
  const office = { id: KIND, built_in_key: "office", no_sign_in: false, codes: OFFICE };

  it("refuses a tick added or taken away, in words, and writes nothing", async () => {
    const supabase = setup({ "staff_kinds.select": { data: office } });
    const paused = "For now the ticks of Rahat's default kinds stay as they are: editing them would not change what anyone can do yet.";
    expect(await updateKind("sunrise", KIND, { ...draft, codes: OFFICE.filter((c) => c !== "tasks.review") })).toEqual({
      ok: false,
      error: paused,
    });
    expect(await updateKind("sunrise", KIND, { ...draft, codes: [...OFFICE, "marks.all"] })).toEqual({ ok: false, error: paused });
    expect(callsOf(supabase, "staff_kinds", "update")).toHaveLength(0);
    expect(mockRecordEvent).not.toHaveBeenCalled();
  });

  it("still renames and describes it, writing only the name and the description", async () => {
    const supabase = setup({
      "staff_kinds.select": { data: office },
      "staff_kinds.update": { data: [{ id: KIND, version: 1 }] },
    });
    // The same ticks in another order are the same ticks.
    expect(await updateKind("sunrise", KIND, { ...draft, codes: [...OFFICE].reverse() })).toEqual({ ok: true, id: KIND });
    const written = callsOf(supabase, "staff_kinds", "update")[0]!.args[0] as Record<string, unknown>;
    expect(written).toEqual({ name: "Bus conductor", description: draft.description, approved_by: STAFF });
    expect(written).not.toHaveProperty("codes");
    expect(mockRecordEvent.mock.calls[0]![1]).toMatchObject({ action: "staff_kind.updated", payload: { version: 1 } });
  });

  it("holds for every default, such as Transport, not only the five original kinds", async () => {
    const supabase = setup({
      "staff_kinds.select": { data: { id: KIND, built_in_key: "transport", no_sign_in: false, codes: ["pupils.read_names", "transport.manage"] } },
    });
    expect(await updateKind("sunrise", KIND, { ...draft, codes: ["pupils.read_names"] })).toEqual({
      ok: false,
      error: expect.stringContaining("Rahat's default kinds"),
    });
    expect(callsOf(supabase, "staff_kinds", "update")).toHaveLength(0);
  });
});
