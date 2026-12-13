import { beforeEach, describe, expect, it, vi } from "vitest";
import { WORKING_FILES_WORDS as W } from "@/lib/leaving/working-files";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

/**
 * The admin's Change and Drop on a leaver's "Working files" (F-068, L17c;
 * checks 6 to 8 of docs/leaving-plan.md, Part 11), as server actions with
 * Supabase and "who is asking" mocked: what is asked of the database, and
 * its refusals in words. Whether the change is allowed (the admin, up to the
 * end of her last day, a part of her work) is the database's to decide
 * (change_file_part(), drop_file_piece(), migration 20261213110000, the
 * tenant-isolation suite).
 */

const { mockGateAdmin, mockRevalidatePath } = vi.hoisted(() => ({ mockGateAdmin: vi.fn(), mockRevalidatePath: vi.fn() }));
vi.mock("@/app/[school]/admin/action-gate", () => ({ gateAdmin: mockGateAdmin }));
vi.mock("next/cache", () => ({ revalidatePath: mockRevalidatePath }));

import { changeFilePart, dropFilePiece } from "./working-files";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SCHOOL = id(1);
const GUPTA = id(2);
const MARKS_DRAFT = id(3);
const HINDI_6A = id(61);
const INHALER_PASSAGE = id(500);

function admin(responses: MockResponses = {}) {
  const supabase = createMockSupabase({ user: { id: id(9) }, responses });
  mockGateAdmin.mockResolvedValue({ ok: true, actor: { supabase, schoolId: SCHOOL, slug: "sunrise" } });
  return supabase;
}

const rpcs = (db: ReturnType<typeof createMockSupabase>) => db.calls.filter((c) => c.method === "rpc").map((c) => [c.table, c.args[0]]);

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("the admin changes the part one of Mrs Gupta's files goes with", () => {
  it("moves 'Unit Test 2 marks draft' to Hindi, 6-A, so it goes to Mr Verma (check 6)", async () => {
    const db = admin({ "rpc.change_file_part": { data: null, error: null } });
    const result = await changeFilePart("sunrise", { staffId: GUPTA, documentId: MARKS_DRAFT, part: "group", ref: HINDI_6A });
    expect(result).toEqual({ ok: true });
    expect(rpcs(db)).toEqual([["rpc.change_file_part", { p_school: SCHOOL, p_document: MARKS_DRAFT, p_part: "group", p_ref: HINDI_6A }]]);
    expect(mockRevalidatePath).toHaveBeenCalledWith(`/sunrise/admin/staff/${GUPTA}`);
  });

  it("sends a file back to going as before with no part", async () => {
    const db = admin({ "rpc.change_file_part": { data: null, error: null } });
    expect(await changeFilePart("sunrise", { staffId: GUPTA, documentId: MARKS_DRAFT, part: null, ref: null })).toEqual({ ok: true });
    expect(rpcs(db)).toEqual([["rpc.change_file_part", { p_school: SCHOOL, p_document: MARKS_DRAFT, p_part: null, p_ref: null }]]);
  });

  it("asks nothing of the database for a part without its reference, or an address that is not a file", async () => {
    const db = admin();
    for (const input of [
      { staffId: GUPTA, documentId: MARKS_DRAFT, part: "group", ref: null },
      { staffId: GUPTA, documentId: MARKS_DRAFT, part: null, ref: HINDI_6A },
      { staffId: GUPTA, documentId: "not-a-file", part: "group", ref: HINDI_6A },
      { staffId: "x", documentId: MARKS_DRAFT, part: "group", ref: HINDI_6A },
      { staffId: GUPTA, documentId: MARKS_DRAFT, part: "Group; drop", ref: HINDI_6A },
    ]) {
      expect(await changeFilePart("sunrise", input)).toEqual({ ok: false, error: W.tryAgain });
    }
    expect(rpcs(db)).toEqual([]);
  });

  it("puts the database's refusals in words: not the admin, her last day ended, not her part", async () => {
    const cases: [{ code?: string; hint?: string }, string][] = [
      [{ code: "42501", hint: "files_not_admin" }, W.notAdmin],
      [{ code: "23514", hint: "files_not_leaving" }, W.notLeaving],
      [{ code: "23514", hint: "files_not_her_part" }, W.notHerPart],
      [{ code: "XX000" }, W.tryAgain],
    ];
    for (const [error, words] of cases) {
      admin({ "rpc.change_file_part": { data: null, error: { message: "refused", ...error } } });
      expect(await changeFilePart("sunrise", { staffId: GUPTA, documentId: MARKS_DRAFT, part: "group", ref: HINDI_6A })).toEqual({ ok: false, error: words });
    }
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });

  it("refuses whoever is not the admin before asking the database (check 8: Mrs Gupta cannot change it)", async () => {
    mockGateAdmin.mockResolvedValue({ ok: false, error: "Only the school's admin can do that." });
    expect(await changeFilePart("sunrise", { staffId: GUPTA, documentId: MARKS_DRAFT, part: "group", ref: HINDI_6A })).toEqual({
      ok: false,
      error: "Only the school's admin can do that.",
    });
  });
});

describe("the admin drops a passage Rahat found", () => {
  it("drops the paragraph about Aarav's inhaler, so Ms Kapoor receives nothing from that file (check 7)", async () => {
    const db = admin({ "rpc.drop_file_piece": { data: null, error: null } });
    expect(await dropFilePiece("sunrise", { staffId: GUPTA, pieceId: INHALER_PASSAGE, drop: true })).toEqual({ ok: true });
    expect(rpcs(db)).toEqual([["rpc.drop_file_piece", { p_school: SCHOOL, p_piece: INHALER_PASSAGE, p_drop: true }]]);
    expect(mockRevalidatePath).toHaveBeenCalledWith(`/sunrise/admin/staff/${GUPTA}`);
  });

  it("lets it go again with Undo", async () => {
    const db = admin({ "rpc.drop_file_piece": { data: null, error: null } });
    expect(await dropFilePiece("sunrise", { staffId: GUPTA, pieceId: INHALER_PASSAGE, drop: false })).toEqual({ ok: true });
    expect(rpcs(db)).toEqual([["rpc.drop_file_piece", { p_school: SCHOOL, p_piece: INHALER_PASSAGE, p_drop: false }]]);
  });

  it("puts the database's refusals in words, and asks nothing for an address that is not a passage", async () => {
    admin({ "rpc.drop_file_piece": { data: null, error: { message: "refused", code: "23514", hint: "files_not_leaving" } } });
    expect(await dropFilePiece("sunrise", { staffId: GUPTA, pieceId: INHALER_PASSAGE, drop: true })).toEqual({ ok: false, error: W.notLeaving });
    const db = admin();
    expect(await dropFilePiece("sunrise", { staffId: GUPTA, pieceId: "x", drop: true })).toEqual({ ok: false, error: W.tryAgain });
    expect(rpcs(db)).toEqual([]);
  });
});
