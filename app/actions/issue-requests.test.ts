import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";
import { DOCUMENTS_WORDS, ISSUE_WORDS, REQUEST_WORDS } from "@/lib/documents/words";

/**
 * Send to be issued, Take it back and Send back, as server actions, with
 * Supabase and "who is asking" mocked: the address is checked first, the
 * person is read again before anything is done, each runs as the person
 * through its database function, a refusal arrives in words, and the
 * document's page and the school's pages are refreshed. Who may do each is
 * the database's, proven in the tenant-isolation suite.
 */

const { mockStaffForAction, mockRevalidatePath } = vi.hoisted(() => ({
  mockStaffForAction: vi.fn(),
  mockRevalidatePath: vi.fn(),
}));
vi.mock("@/lib/school/staff-actor", () => ({ staffForAction: mockStaffForAction }));
vi.mock("next/cache", () => ({ revalidatePath: mockRevalidatePath }));

import { sendBackIssueRequest, sendDocumentToBeIssued, takeBackIssueRequest } from "./issue-requests";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SCHOOL = id(1);
const USER = id(2);
const DOC = id(3);
const CHILD = id(4);
const REQUEST = id(5);
const words = DOCUMENTS_WORDS;
const r = REQUEST_WORDS.errors;

function setup(responses: MockResponses = {}, user: { id: string } | null = { id: USER }) {
  const supabase = createMockSupabase({ user, responses });
  mockStaffForAction.mockResolvedValue({
    ok: true,
    actor: { supabase, schoolId: SCHOOL, slug: "sunrise", staffId: id(7), role: "teacher", fullName: "Priya Sharma", codes: [] },
  });
  return supabase;
}

const refused = (hint: string, code = "23514") => ({ data: null, error: { code, hint, message: "refused" } });

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("sendDocumentToBeIssued", () => {
  it("sends as the person, with the kind, child, title and note, and refreshes the page and the school's pages", async () => {
    const supabase = setup({ "rpc.send_document_to_be_issued": { data: REQUEST } });
    expect(
      await sendDocumentToBeIssued("sunrise", {
        documentId: DOC.toUpperCase(),
        kind: "certificate",
        studentId: CHILD.toUpperCase(),
        title: "  Bonafide certificate ",
        note: " For the bank ",
      }),
    ).toEqual({ ok: true });
    expect(mockStaffForAction).toHaveBeenCalledWith("sunrise");
    expect(supabase.callsFor("rpc.send_document_to_be_issued")[0]!.args[0]).toEqual({
      p_document: DOC,
      p_kind: "certificate",
      p_student: CHILD,
      p_title: "Bonafide certificate",
      p_note: "For the bank",
    });
    expect(mockRevalidatePath).toHaveBeenCalledWith(`/sunrise/workspace/${DOC}`);
    expect(mockRevalidatePath).toHaveBeenCalledWith("/sunrise", "layout");
  });

  it("leaves an empty note out, and sends no child as none", async () => {
    const supabase = setup();
    expect(await sendDocumentToBeIssued("sunrise", { documentId: DOC, kind: "circular", title: "Winter timings", note: "   " })).toEqual({ ok: true });
    expect(supabase.callsFor("rpc.send_document_to_be_issued")[0]!.args[0]).toEqual({
      p_document: DOC,
      p_kind: "circular",
      p_student: null,
      p_title: "Winter timings",
    });
  });

  it("refuses an address it cannot read, a signed-out person, a kind Rahat does not issue this way, an empty title or a long note before sending", async () => {
    const supabase = setup();
    expect(await sendDocumentToBeIssued("sunrise", { documentId: "nope", kind: "letter", title: "x" })).toEqual({ ok: false, error: ISSUE_WORDS.errors.gone });
    expect(await sendDocumentToBeIssued("sunrise", { documentId: DOC, kind: "letter", studentId: "../x", title: "x" })).toEqual({
      ok: false,
      error: ISSUE_WORDS.errors.child,
    });
    expect(await sendDocumentToBeIssued("sunrise", { documentId: DOC, kind: "report_card", title: "x" })).toEqual({ ok: false, error: ISSUE_WORDS.errors.kind });
    expect(await sendDocumentToBeIssued("sunrise", { documentId: DOC, kind: "letter", title: "   " })).toEqual({ ok: false, error: ISSUE_WORDS.errors.title });
    expect(await sendDocumentToBeIssued("sunrise", { documentId: DOC, kind: "letter", title: "x", note: "n".repeat(1001) })).toEqual({ ok: false, error: r.note });
    expect(supabase.callsFor("rpc.send_document_to_be_issued")).toEqual([]);
    expect(mockRevalidatePath).not.toHaveBeenCalled();
    setup({}, null);
    expect(await sendDocumentToBeIssued("sunrise", { documentId: DOC, kind: "letter", title: "x" })).toEqual({ ok: false, error: words.signIn });
    mockStaffForAction.mockResolvedValue({ ok: false, refusal: "not_staff" });
    expect(await sendDocumentToBeIssued("sunrise", { documentId: DOC, kind: "letter", title: "x" })).toEqual({ ok: false, error: words.refusals.not_staff });
  });

  it("says each refusal of the database in words, and does not refresh", async () => {
    const cases: [string, string, string?][] = [
      ["documents_waiting", r.waiting],
      ["documents_locked", r.editing],
      ["documents_issue_kind", r.kind],
      ["documents_issue_child", ISSUE_WORDS.errors.child],
      ["documents_issue_empty", ISSUE_WORDS.errors.empty],
      ["documents_kind", r.notADocument],
      ["documents_deleted", ISSUE_WORDS.errors.gone],
      ["documents_no_access", words.refusals.no_access, "42501"],
      ["something_new", words.refusals.try_again],
    ];
    for (const [hint, error, code] of cases) {
      setup({ "rpc.send_document_to_be_issued": refused(hint, code) });
      expect(await sendDocumentToBeIssued("sunrise", { documentId: DOC, kind: "letter", title: "x" })).toEqual({ ok: false, error });
    }
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });
});

describe("takeBackIssueRequest", () => {
  it("takes it back as the person and refreshes, refused or not", async () => {
    const supabase = setup();
    expect(await takeBackIssueRequest("sunrise", { requestId: REQUEST.toUpperCase(), documentId: DOC })).toEqual({ ok: true });
    expect(supabase.callsFor("rpc.take_back_issue_request")[0]!.args[0]).toEqual({ p_request: REQUEST });
    expect(mockRevalidatePath).toHaveBeenCalledWith(`/sunrise/workspace/${DOC}`);
    vi.clearAllMocks();
    setup({ "rpc.take_back_issue_request": refused("documents_request_gone") });
    expect(await takeBackIssueRequest("sunrise", { requestId: REQUEST, documentId: DOC })).toEqual({ ok: false, error: r.gone });
    // A refusal most often means it was issued or sent back a moment ago: the page shows where it stands.
    expect(mockRevalidatePath).toHaveBeenCalledWith(`/sunrise/workspace/${DOC}`);
  });

  it("refuses an address it cannot read before asking", async () => {
    const supabase = setup();
    expect(await takeBackIssueRequest("sunrise", { requestId: "nope", documentId: DOC })).toEqual({ ok: false, error: ISSUE_WORDS.errors.gone });
    expect(supabase.callsFor("rpc.take_back_issue_request")).toEqual([]);
  });
});

describe("sendBackIssueRequest", () => {
  it("sends it back as the person with the note, and refreshes", async () => {
    const supabase = setup();
    expect(await sendBackIssueRequest("sunrise", { requestId: REQUEST, documentId: DOC, reply: " Add the date of birth " })).toEqual({ ok: true });
    expect(supabase.callsFor("rpc.send_back_issue_request")[0]!.args[0]).toEqual({ p_request: REQUEST, p_reply: "Add the date of birth" });
    expect(mockRevalidatePath).toHaveBeenCalledWith("/sunrise", "layout");
  });

  it("needs a note on what to change, and says the database's refusal in words", async () => {
    const supabase = setup();
    expect(await sendBackIssueRequest("sunrise", { requestId: REQUEST, documentId: DOC, reply: "  " })).toEqual({ ok: false, error: r.reply });
    expect(await sendBackIssueRequest("sunrise", { requestId: REQUEST, documentId: DOC, reply: "n".repeat(1001) })).toEqual({ ok: false, error: r.reply });
    expect(supabase.callsFor("rpc.send_back_issue_request")).toEqual([]);
    setup({ "rpc.send_back_issue_request": refused("documents_no_access", "42501") });
    expect(await sendBackIssueRequest("sunrise", { requestId: REQUEST, documentId: DOC, reply: "Fix it" })).toEqual({ ok: false, error: words.refusals.no_access });
  });
});
