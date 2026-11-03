import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type CallRecord, type MockResponses } from "@/lib/test-utils/supabase-mock";

/**
 * The school's other documents' actions ("Show Rahat your document"), with
 * Supabase and the admin gate mocked (the gate's rules are
 * lib/school/admin-action.test.ts's). Here: Make changes opens the
 * document's draft, or makes one from the version in use, never a second
 * one; a version is put in use; the ledger; and the database's refusals in
 * words. Who may do any of it (the admin alone) and that an active version
 * never changes are the database's own rules, proven in the RLS suite.
 */

const { mockGateAdmin, mockRevalidatePath, mockRecordEvent } = vi.hoisted(() => ({
  mockGateAdmin: vi.fn(),
  mockRevalidatePath: vi.fn(),
  mockRecordEvent: vi.fn(),
}));
vi.mock("@/app/[school]/admin/action-gate", () => ({ gateAdmin: mockGateAdmin }));
vi.mock("next/cache", () => ({ revalidatePath: mockRevalidatePath }));
vi.mock("@/lib/events", () => ({ recordEvent: mockRecordEvent }));

import { activateSchoolDocument, startSchoolDocumentChanges } from "./setup-school-documents";

const SCHOOL = "aaaaaaaa-0000-4000-8000-000000000001";
const ACTIVE = "22222222-0000-4000-8000-000000000001";
const DRAFT = "22222222-0000-4000-8000-000000000002";
const OLD = "22222222-0000-4000-8000-000000000004";
const NEW = "22222222-0000-4000-8000-000000000003";
const FILE = "33333333-0000-4000-8000-000000000001";
const TRY_AGAIN = "Couldn't save. Try again in a moment.";
const BODY = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "This is to certify that" }] }] };

const row = (over: Record<string, unknown>) => ({
  id: ACTIVE,
  kind: "certificate",
  name: "Bonafide certificate",
  status: "active",
  source: "example",
  made_at: "2026-11-03T06:00:00Z",
  activated_at: "2026-11-03T06:05:00Z",
  retired_at: null,
  ...over,
});

/** The layouts read: the list, or one version by id with its body. */
function layouts(rows: Record<string, unknown>[]) {
  return (chain: CallRecord[]) => {
    const byId = chain.find((c) => c.method === "eq" && c.args[0] === "id");
    if (!byId) return { data: rows };
    const found = rows.find((r) => r.id === byId.args[1]);
    return { data: found ? { body: BODY, example_file_id: FILE, unplaced: [], ...found } : null };
  };
}

function setup(responses: MockResponses = {}) {
  const supabase = createMockSupabase({ user: { id: "admin-user" }, responses });
  mockGateAdmin.mockResolvedValue({ ok: true, actor: { supabase, schoolId: SCHOOL, slug: "sunrise", staffId: "staff-admin" } });
  return supabase;
}
const rpc = (s: { calls: CallRecord[] }, name: string) => s.calls.filter((c) => c.table === `rpc.${name}`).map((c) => c.args[0] as Record<string, unknown>);

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("startSchoolDocumentChanges", () => {
  it("makes a draft from the version in use, naming it, the school's own document and its kind and name", async () => {
    const retired = row({ id: OLD, status: "retired", retired_at: "2026-11-03T06:05:00Z" });
    const s = setup({ "document_layouts.select": layouts([row({}), retired]), "rpc.save_layout_draft": { data: NEW } });
    // Opened at an earlier version: the draft still starts from the version in use.
    expect(await startSchoolDocumentChanges("sunrise", { layoutId: OLD })).toEqual({ ok: true, layoutId: NEW });
    expect(rpc(s, "save_layout_draft")).toEqual([
      { p_school_id: SCHOOL, p_kind: "certificate", p_name: "Bonafide certificate", p_body: BODY, p_source: "example", p_example_file_id: FILE, p_replaces: ACTIVE },
    ]);
    expect(mockRecordEvent).toHaveBeenCalledWith(
      s,
      expect.objectContaining({ entityId: NEW, action: "document_layout.drafted", payload: { kind: "certificate", name: "Bonafide certificate", from: "in_use" } }),
    );
    expect(mockRevalidatePath).toHaveBeenCalledWith("/sunrise/admin", "layout");
  });

  it("opens the draft already there, never a second one", async () => {
    const s = setup({ "document_layouts.select": layouts([row({ id: DRAFT, status: "draft", activated_at: null }), row({})]) });
    expect(await startSchoolDocumentChanges("sunrise", { layoutId: ACTIVE })).toEqual({ ok: true, layoutId: DRAFT });
    expect(rpc(s, "save_layout_draft")).toEqual([]);
  });

  it("refuses a version it cannot find, and puts the database's refusals into words", async () => {
    setup({ "document_layouts.select": layouts([]) });
    expect(await startSchoolDocumentChanges("sunrise", { layoutId: ACTIVE })).toEqual({ ok: false, error: "That version is not there any more. Reload the page." });
    expect(await startSchoolDocumentChanges("sunrise", { layoutId: "../x" })).toMatchObject({ ok: false });
    setup({ "document_layouts.select": layouts([row({})]), "rpc.save_layout_draft": { error: { hint: "documents_not_admin" } } });
    expect(await startSchoolDocumentChanges("sunrise", { layoutId: ACTIVE })).toEqual({ ok: false, error: "Only your school's admin can change this." });
    setup({ "document_layouts.select": { error: { message: "down" } } });
    expect(await startSchoolDocumentChanges("sunrise", { layoutId: ACTIVE })).toEqual({ ok: false, error: TRY_AGAIN });
  });
});

describe("activateSchoolDocument", () => {
  it("puts a version in use and writes the ledger", async () => {
    const s = setup({ "document_layouts.select": layouts([row({ id: DRAFT, status: "draft", activated_at: null })]) });
    expect(await activateSchoolDocument("sunrise", { layoutId: DRAFT })).toEqual({ ok: true, layoutId: DRAFT });
    expect(rpc(s, "activate_layout")).toEqual([{ p_layout: DRAFT }]);
    expect(mockRecordEvent).toHaveBeenCalledWith(
      s,
      expect.objectContaining({ action: "document_layout.activated", payload: { kind: "certificate", name: "Bonafide certificate", again: false } }),
    );
  });

  it("says what is left to place, refuses a version it cannot find, and is the admin's alone", async () => {
    setup({ "document_layouts.select": layouts([row({ id: DRAFT, status: "draft" })]), "rpc.activate_layout": { error: { hint: "documents_layout" } } });
    expect(await activateSchoolDocument("sunrise", { layoutId: DRAFT })).toEqual({
      ok: false,
      error: "Settle everything under For you to place before putting the document in use.",
    });
    setup({ "document_layouts.select": layouts([]) });
    expect(await activateSchoolDocument("sunrise", { layoutId: DRAFT })).toMatchObject({ ok: false });
    mockGateAdmin.mockResolvedValue({ ok: false, error: "Only your school's admin can change this." });
    expect(await activateSchoolDocument("sunrise", { layoutId: DRAFT })).toEqual({ ok: false, error: "Only your school's admin can change this." });
  });
});
