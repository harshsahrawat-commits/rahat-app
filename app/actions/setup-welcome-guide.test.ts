import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

/**
 * The welcome guide's set-up actions (docs/admissions.md, step 10), with the
 * admin check, the secret key's storage and the ledger mocked. The database's
 * own rules (only the admin writes the guide; record_book_list records only an
 * upload's pages that arrived and fit) are proven in the tenant-isolation
 * suite; here: what is checked first, what is written, and the refusals in words.
 */

const { mockGateAdmin, mockRevalidatePath, mockRecordEvent, mockCreateAdminClient, mockSignedUpload } = vi.hoisted(() => ({
  mockGateAdmin: vi.fn(),
  mockRevalidatePath: vi.fn(),
  mockRecordEvent: vi.fn(),
  mockCreateAdminClient: vi.fn(),
  mockSignedUpload: vi.fn(),
}));
vi.mock("@/app/[school]/admin/action-gate", () => ({ gateAdmin: mockGateAdmin }));
vi.mock("next/cache", () => ({ revalidatePath: mockRevalidatePath }));
vi.mock("@/lib/events", () => ({ recordEvent: mockRecordEvent }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: mockCreateAdminClient }));

import { bookListUploadLinks, recordBookList, saveWelcomeGuide } from "./setup-welcome-guide";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SCHOOL = id(1);
const CLASS = id(2);
const LIST = id(3);
const guide = { timings: " 7:45 am to 2 pm \r\n", first_day: "", uniform: "Shah Uniforms", contacts: "" };

function asAdmin(responses: MockResponses = {}) {
  const supabase = createMockSupabase({ user: { id: "admin-user" }, responses });
  mockGateAdmin.mockResolvedValue({ ok: true, actor: { supabase, schoolId: SCHOOL, slug: "sunrise", staffId: id(9) } });
  return supabase;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  mockSignedUpload.mockImplementation(async (path: string) => ({ data: { token: `token-for-${path}` }, error: null }));
  mockCreateAdminClient.mockReturnValue({ storage: { from: () => ({ createSignedUploadUrl: mockSignedUpload, list: async () => ({ data: [], error: null }) }) } });
});

describe("saving the guide's words", () => {
  it("writes the four parts, tidied, as the admin, and records which parts are written", async () => {
    const supabase = asAdmin();
    expect(await saveWelcomeGuide("sunrise", guide)).toEqual({ ok: true });
    const upsert = supabase.callsFor("school_welcome_guides").find((c) => c.method === "upsert");
    expect(upsert?.args).toEqual([
      { school_id: SCHOOL, timings: "7:45 am to 2 pm", first_day: "", uniform: "Shah Uniforms", contacts: "" },
      { onConflict: "school_id" },
    ]);
    expect(mockRecordEvent.mock.calls[0]![1]).toMatchObject({ action: "welcome_guide.saved", payload: { written: ["timings", "uniform"] } });
    expect(mockRevalidatePath).toHaveBeenCalledWith("/[school]", "layout");
  });

  it("refuses a part over 2,000 characters before asking who is asking, and passes on the admin check's refusal", async () => {
    expect(await saveWelcomeGuide("sunrise", { ...guide, uniform: "x".repeat(2001) })).toEqual({
      ok: false,
      error: 'Keep "Uniform" to 2,000 characters.',
    });
    expect(mockGateAdmin).not.toHaveBeenCalled();
    mockGateAdmin.mockResolvedValue({ ok: false, error: "This is for the school's admin." });
    expect(await saveWelcomeGuide("sunrise", guide)).toEqual({ ok: false, error: "This is for the school's admin." });
  });

  it("says plainly when the save fails", async () => {
    asAdmin({ "school_welcome_guides.upsert": { error: { code: "08006" } } });
    expect(await saveWelcomeGuide("sunrise", guide)).toEqual({ ok: false, error: "Couldn't save. Try again in a moment." });
    asAdmin({ "school_welcome_guides.upsert": { error: { code: "42501" } } });
    expect(await saveWelcomeGuide("sunrise", guide)).toEqual({ ok: false, error: "Only the school's admin writes the welcome guide." });
    expect(mockRecordEvent).not.toHaveBeenCalled();
  });
});

describe("uploading a book list", () => {
  const pages = [
    { type: "image/jpeg", size: 2000 },
    { type: "image/png", size: 3000 },
  ];

  it("makes a one-time link for each page, in the Class's folder, after the admin's own read has found the Class", async () => {
    const supabase = asAdmin({ "class_levels.select": { data: { id: CLASS } } });
    const result = await bookListUploadLinks("sunrise", { classLevelId: CLASS, files: pages });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.links.map((l) => [l.n, l.path])).toEqual([
      [1, `arriving/${SCHOOL}/book-lists/${CLASS}/${result.listId}-1.jpg`],
      [2, `arriving/${SCHOOL}/book-lists/${CLASS}/${result.listId}-2.png`],
    ]);
    expect(result.links[0]!.token).toBe(`token-for-${result.links[0]!.path}`);
    expect(supabase.callsFor("class_levels")).toContainEqual(expect.objectContaining({ method: "eq", args: ["school_id", SCHOOL] }));
  });

  it("refuses files that don't make a list before anything else, and a Class that isn't the school's", async () => {
    expect(await bookListUploadLinks("sunrise", { classLevelId: CLASS, files: [] })).toEqual({ ok: false, error: "Choose the book list's file first." });
    expect(
      await bookListUploadLinks("sunrise", {
        classLevelId: CLASS,
        files: [
          { type: "application/pdf", size: 10 },
          { type: "image/jpeg", size: 10 },
        ],
      }),
    ).toMatchObject({ ok: false, error: expect.stringContaining("A PDF is the whole list") });
    expect(await bookListUploadLinks("sunrise", { classLevelId: CLASS, files: [{ type: "image/heic", size: 10 }] })).toEqual({
      ok: false,
      error: "Choose a PDF, a JPEG or a PNG.",
    });
    expect(mockGateAdmin).not.toHaveBeenCalled();
    asAdmin({ "class_levels.select": { data: null } });
    expect(await bookListUploadLinks("sunrise", { classLevelId: CLASS, files: pages })).toMatchObject({ ok: false, error: expect.stringContaining("no longer in your school") });
    expect(mockSignedUpload).not.toHaveBeenCalled();
  });

  it("says when the upload can't start", async () => {
    asAdmin({ "class_levels.select": { data: { id: CLASS } } });
    mockSignedUpload.mockResolvedValue({ data: null, error: { message: "storage down" } });
    expect(await bookListUploadLinks("sunrise", { classLevelId: CLASS, files: pages })).toEqual({
      ok: false,
      error: "Couldn't start the upload. Try again in a moment.",
    });
  });

  it("records what arrived as the admin, and puts the database's refusals into words", async () => {
    const supabase = asAdmin({ "rpc.record_book_list": { data: 2 } });
    expect(await recordBookList("sunrise", { classLevelId: CLASS, listId: LIST })).toEqual({ ok: true });
    expect(supabase.callsFor("rpc.record_book_list")[0]?.args[0]).toEqual({ p_school_id: SCHOOL, p_class_level_id: CLASS, p_list_id: LIST });
    expect(mockRevalidatePath).toHaveBeenCalledWith("/[school]", "layout");
    for (const [error, said] of [
      [{ hint: "book_list_empty" }, "The file didn't arrive. Try the upload again."],
      [{ hint: "class_unknown" }, "That Class is no longer in your school. Reload the page."],
      [{ code: "42501", hint: "book_list_not_allowed" }, "Only the school's admin writes the welcome guide."],
      [{ code: "08006" }, "Couldn't save. Try again in a moment."],
    ] as const) {
      asAdmin({ "rpc.record_book_list": { error } });
      expect(await recordBookList("sunrise", { classLevelId: CLASS, listId: LIST })).toEqual({ ok: false, error: said });
    }
  });
});
