import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type CallRecord, type MockResponses } from "@/lib/test-utils/supabase-mock";
import { fieldChip } from "@/lib/documents/fields";
import { hpcLayoutBody } from "@/lib/documents/hpc";

/**
 * School set-up › Documents › Report cards' actions, with Supabase mocked and
 * the admin gate too (its rules are lib/school/admin-action.test.ts's). Here:
 * a draft made from the card in use or from Rahat's card, never a second
 * draft; Rahat's card put in use as it is; a page saved only as the editor's
 * schema keeps it and naming only Rahat's records; a draft put back to
 * Rahat's card; a version put in use; the ledger; and the database's
 * refusals in words. Who may do any of it (the admin alone) and that an
 * active version never changes are the database's own rules, proven in the
 * RLS suite.
 */

const { mockGateAdmin, mockRevalidatePath, mockRecordEvent } = vi.hoisted(() => ({
  mockGateAdmin: vi.fn(),
  mockRevalidatePath: vi.fn(),
  mockRecordEvent: vi.fn(),
}));
vi.mock("@/app/[school]/admin/action-gate", () => ({ gateAdmin: mockGateAdmin }));
vi.mock("next/cache", () => ({ revalidatePath: mockRevalidatePath }));
vi.mock("@/lib/events", () => ({ recordEvent: mockRecordEvent }));

import { activateReportCard, chooseRahatsReportCard, putRahatsCardBack, saveReportCardDraft, startReportCardChanges } from "./setup-layouts";

const SCHOOL = "aaaaaaaa-0000-4000-8000-000000000001";
const STAFF = "staff-admin";
const ACTIVE = "22222222-0000-4000-8000-000000000001";
const DRAFT = "22222222-0000-4000-8000-000000000002";
const NEW = "22222222-0000-4000-8000-000000000003";
const TRY_AGAIN = "Couldn't save. Try again in a moment.";

const row = (over: Record<string, unknown>) => ({
  id: ACTIVE,
  name: "Middle stage",
  status: "active",
  source: "cbse_hpc",
  made_at: "2026-11-02T06:00:00Z",
  activated_at: "2026-11-02T06:05:00Z",
  retired_at: null,
  ...over,
});
const OWN_BODY = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Our own card" }] }] };

/** The layouts read: the list, or one version by id with its body. */
function layouts(rows: Record<string, unknown>[]) {
  return (chain: CallRecord[]) => {
    const byId = chain.find((c) => c.method === "eq" && c.args[0] === "id");
    if (!byId) return { data: rows };
    const found = rows.find((r) => r.id === byId.args[1]);
    return { data: found ? { body: OWN_BODY, example_file_id: null, ...found } : null };
  };
}

function setup(responses: MockResponses = {}) {
  const supabase = createMockSupabase({ user: { id: "admin-user" }, responses });
  mockGateAdmin.mockResolvedValue({ ok: true, actor: { supabase, schoolId: SCHOOL, slug: "sunrise", staffId: STAFF } });
  return supabase;
}
const rpc = (s: ReturnType<typeof setup>, name: string) => s.calls.filter((c) => c.table === `rpc.${name}`).map((c) => c.args[0] as Record<string, unknown>);

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("startReportCardChanges", () => {
  it("is the admin's alone", async () => {
    mockGateAdmin.mockResolvedValue({ ok: false, error: "Only your school's admin can change this." });
    expect(await startReportCardChanges("sunrise", { stage: "middle" })).toEqual({ ok: false, error: "Only your school's admin can change this." });
  });

  it("makes a draft of the card in use, naming it as the version it changes", async () => {
    const s = setup({ "document_layouts.select": layouts([row({})]), "rpc.save_layout_draft": { data: NEW } });
    expect(await startReportCardChanges("sunrise", { stage: "middle" })).toEqual({ ok: true, layoutId: NEW });
    expect(rpc(s, "save_layout_draft")).toEqual([
      { p_school_id: SCHOOL, p_kind: "report_card", p_name: "Middle stage", p_body: OWN_BODY, p_source: "cbse_hpc", p_example_file_id: undefined, p_replaces: ACTIVE },
    ]);
    expect(mockRecordEvent).toHaveBeenCalledWith(s, expect.objectContaining({ entityType: "document_layout", entityId: NEW, action: "document_layout.drafted", payload: { stage: "middle", from: "in_use" } }));
    expect(mockRevalidatePath).toHaveBeenCalledWith("/sunrise/admin", "layout");
  });

  it("makes a draft of Rahat's card when none is in use", async () => {
    const s = setup({ "document_layouts.select": layouts([]), "rpc.save_layout_draft": { data: NEW } });
    expect(await startReportCardChanges("sunrise", { stage: "foundational" })).toEqual({ ok: true, layoutId: NEW });
    expect(rpc(s, "save_layout_draft")[0]).toMatchObject({ p_name: "Foundational stage", p_body: hpcLayoutBody("foundational"), p_source: "cbse_hpc", p_replaces: undefined });
  });

  it("opens the draft already there rather than making a second", async () => {
    const s = setup({ "document_layouts.select": layouts([row({ id: DRAFT, status: "draft", activated_at: null }), row({})]) });
    expect(await startReportCardChanges("sunrise", { stage: "middle" })).toEqual({ ok: true, layoutId: DRAFT });
    expect(rpc(s, "save_layout_draft")).toEqual([]);
  });

  it("refuses a stage it does not know, and says try again when a read fails", async () => {
    setup();
    expect(await startReportCardChanges("sunrise", { stage: "tertiary" })).toMatchObject({ ok: false });
    setup({ "document_layouts.select": { error: { message: "down" } } });
    expect(await startReportCardChanges("sunrise", { stage: "middle" })).toEqual({ ok: false, error: TRY_AGAIN });
  });
});

describe("chooseRahatsReportCard", () => {
  it("saves Rahat's card as a draft and puts it in use", async () => {
    const s = setup({ "document_layouts.select": layouts([]), "rpc.save_layout_draft": { data: NEW } });
    expect(await chooseRahatsReportCard("sunrise", { stage: "secondary" })).toEqual({ ok: true, layoutId: NEW });
    expect(rpc(s, "save_layout_draft")[0]).toMatchObject({ p_name: "Secondary stage", p_body: hpcLayoutBody("secondary") });
    expect(rpc(s, "activate_layout")).toEqual([{ p_layout: NEW }]);
    expect(mockRecordEvent).toHaveBeenCalledWith(s, expect.objectContaining({ action: "document_layout.activated", payload: { stage: "secondary" } }));
  });
});

describe("saveReportCardDraft", () => {
  const page = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Name: " }, fieldChip("child.name")] }] };
  const NONE = { "document_layouts.select": { data: { unplaced: [] } } };
  const HOUSE = { id: "u1", label: "House", reason: "no_record", maybe: null, note: "Top right.", blockId: "card-3" };
  const DAYS = { id: "u2", label: "Days", reason: "unsure", maybe: "attendance.present", note: "", blockId: null };
  const PLACES = { "document_layouts.select": { data: { unplaced: [HOUSE, DAYS] } } };

  it("saves the page as the editor's schema writes it", async () => {
    const s = setup(NONE);
    expect(await saveReportCardDraft("sunrise", { layoutId: DRAFT, body: page })).toEqual({ ok: true, layoutId: DRAFT });
    const sent = rpc(s, "change_layout_draft")[0]!;
    expect(sent.p_layout).toBe(DRAFT);
    expect(JSON.stringify(sent.p_body)).toContain('"key":"child.name"');
    expect(sent.p_unplaced).toEqual([]);
  });

  it("keeps the places still to settle on a draft from the school's own card, which a save can only take away", async () => {
    const s = setup(PLACES);
    await saveReportCardDraft("sunrise", { layoutId: DRAFT, body: page });
    await saveReportCardDraft("sunrise", { layoutId: DRAFT, body: page, keep: ["u2", "u9", 7] });
    await saveReportCardDraft("sunrise", { layoutId: DRAFT, body: page, keep: [] });
    expect(rpc(s, "change_layout_draft").map((c) => c.p_unplaced)).toEqual([[HOUSE, DAYS], [DAYS], []]);
    const read = s.calls.filter((c) => c.table === "document_layouts" && c.method === "eq").map((c) => c.args);
    expect(read).toEqual(expect.arrayContaining([["id", DRAFT], ["school_id", SCHOOL], ["kind", "report_card"]]));
  });

  it("refuses a draft it cannot find, and says try again when its places can't be read", async () => {
    const s = setup({ "document_layouts.select": { data: null } });
    expect(await saveReportCardDraft("sunrise", { layoutId: DRAFT, body: page })).toEqual({ ok: false, error: "That version is not there any more. Reload the page." });
    setup({ "document_layouts.select": { error: { message: "down" } } });
    expect(await saveReportCardDraft("sunrise", { layoutId: DRAFT, body: page })).toEqual({ ok: false, error: TRY_AGAIN });
    expect(rpc(s, "change_layout_draft")).toEqual([]);
  });

  it("refuses a page that is not Rahat's, or names a record Rahat does not know, sending nothing", async () => {
    const s = setup();
    expect(await saveReportCardDraft("sunrise", { layoutId: DRAFT, body: { type: "doc", content: [{ type: "script" }] } })).toMatchObject({ ok: false });
    const unknown = { type: "doc", content: [{ type: "paragraph", content: [{ type: "field", attrs: { key: "child.shoe_size", label: "Shoe" } }] }] };
    expect(await saveReportCardDraft("sunrise", { layoutId: DRAFT, body: unknown })).toEqual({
      ok: false,
      error: "The page names a record Rahat doesn't know. Remove it and choose one from Put a record here.",
    });
    expect(await saveReportCardDraft("sunrise", { layoutId: "../x", body: page })).toMatchObject({ ok: false });
    expect(rpc(s, "change_layout_draft")).toEqual([]);
  });

  it("says in words that a version in use cannot change", async () => {
    setup({ ...NONE, "rpc.change_layout_draft": { error: { code: "23514", hint: "documents_layout" } } });
    expect(await saveReportCardDraft("sunrise", { layoutId: ACTIVE, body: page })).toEqual({
      ok: false,
      error: "That version is in use or was used before, so it can't change. Press Make changes to start new changes.",
    });
    setup({ ...NONE, "rpc.change_layout_draft": { error: { code: "42501", hint: "documents_not_admin" } } });
    expect(await saveReportCardDraft("sunrise", { layoutId: DRAFT, body: page })).toEqual({ ok: false, error: "Only your school's admin can change this." });
    setup({ ...NONE, "rpc.change_layout_draft": { error: { code: "08006", message: "down" } } });
    expect(await saveReportCardDraft("sunrise", { layoutId: DRAFT, body: page })).toEqual({ ok: false, error: TRY_AGAIN });
  });
});

describe("putRahatsCardBack", () => {
  it("replaces a draft's page with Rahat's card for its stage", async () => {
    const s = setup({ "document_layouts.select": layouts([row({ id: DRAFT, status: "draft", name: "Preparatory stage", activated_at: null })]) });
    expect(await putRahatsCardBack("sunrise", { layoutId: DRAFT })).toEqual({ ok: true, layoutId: DRAFT });
    expect(rpc(s, "change_layout_draft")).toEqual([{ p_layout: DRAFT, p_body: hpcLayoutBody("preparatory") }]);
  });

  it("refuses a version that is not a draft, or not there", async () => {
    const s = setup({ "document_layouts.select": layouts([row({})]) });
    expect(await putRahatsCardBack("sunrise", { layoutId: ACTIVE })).toMatchObject({ ok: false });
    expect(await putRahatsCardBack("sunrise", { layoutId: NEW })).toEqual({ ok: false, error: "That version is not there any more. Reload the page." });
    expect(rpc(s, "change_layout_draft")).toEqual([]);
  });
});

describe("activateReportCard", () => {
  it("puts a draft in use, or an earlier version again, and says which in the ledger", async () => {
    const s = setup({
      "document_layouts.select": layouts([row({ id: DRAFT, status: "draft", activated_at: null }), row({ id: NEW, status: "retired", retired_at: "2026-11-02T07:00:00Z" })]),
    });
    expect(await activateReportCard("sunrise", { layoutId: DRAFT })).toEqual({ ok: true, layoutId: DRAFT });
    expect(await activateReportCard("sunrise", { layoutId: NEW })).toEqual({ ok: true, layoutId: NEW });
    expect(rpc(s, "activate_layout")).toEqual([{ p_layout: DRAFT }, { p_layout: NEW }]);
    expect(mockRecordEvent).toHaveBeenNthCalledWith(1, s, expect.objectContaining({ entityId: DRAFT, payload: { stage: "middle", again: false } }));
    expect(mockRecordEvent).toHaveBeenNthCalledWith(2, s, expect.objectContaining({ entityId: NEW, payload: { stage: "middle", again: true } }));
  });

  it("refuses a version that is not one of the school's report cards, and puts the database's refusal into words", async () => {
    setup({ "document_layouts.select": layouts([]) });
    expect(await activateReportCard("sunrise", { layoutId: NEW })).toEqual({ ok: false, error: "That version is not there any more. Reload the page." });
    setup({ "document_layouts.select": layouts([row({ id: DRAFT, status: "draft" })]), "rpc.activate_layout": { error: { code: "23514", hint: "documents_layout" } } });
    expect(await activateReportCard("sunrise", { layoutId: DRAFT })).toEqual({ ok: false, error: "Settle everything under For you to place before putting the card in use." });
    expect(mockRecordEvent).not.toHaveBeenCalled();
  });
});
