import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";
import { DOCUMENTS_WORDS, ISSUE_WORDS } from "@/lib/documents/words";

/**
 * Issue and Show it to the family, as server actions, with Supabase, "who
 * is asking" and the issuing itself mocked: the address is checked first,
 * the person is read again before anything is done, the school comes from
 * the address, and the page is refreshed after. The issuing is
 * lib/documents/issuing.test.ts's; who may issue is the database's, proven
 * in the tenant-isolation suite.
 */

const { mockStaffForAction, mockRevalidatePath, mockIssueDocument, mockEmailLetter } = vi.hoisted(() => ({
  mockStaffForAction: vi.fn(),
  mockRevalidatePath: vi.fn(),
  mockIssueDocument: vi.fn(),
  mockEmailLetter: vi.fn(),
}));
// Whether a letter goes by email is lib/leaving/after-days.test.ts's (L13).
vi.mock("@/lib/leaving/after-days", () => ({ emailLetterNote: mockEmailLetter }));
vi.mock("@/lib/school/staff-actor", () => ({ staffForAction: mockStaffForAction }));
vi.mock("next/cache", () => ({ revalidatePath: mockRevalidatePath }));
vi.mock("@/lib/documents/issuing", () => ({ issueDocument: mockIssueDocument }));

import { issueWorkspaceDocument, showIssuedDocumentToFamily } from "./issue";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SCHOOL = id(1);
const USER = id(2);
const DOC = id(3);
const CHILD = id(4);
const ISSUE = id(5);
const words = DOCUMENTS_WORDS;

function setup(responses: MockResponses = {}, user: { id: string } | null = { id: USER }) {
  const supabase = createMockSupabase({ user, responses });
  mockStaffForAction.mockResolvedValue({
    ok: true,
    actor: { supabase, schoolId: SCHOOL, slug: "sunrise", staffId: id(7), role: "principal", fullName: "Anita Rao", codes: [] },
  });
  return supabase;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  mockEmailLetter.mockResolvedValue(null);
});

describe("Mr Khan's relieving letter issued after his days in Rahat (L13)", () => {
  const NOTE = "Emailed to Imran Khan, who no longer signs in to Rahat, with the letter attached.";

  it("check 5: after issuing it, the admin is told the letter was emailed to Mr Khan", async () => {
    const supabase = setup();
    mockIssueDocument.mockResolvedValue({ ok: true, issueId: ISSUE, number: "NGPS/LT/2026-27/0001", issuedOn: "2026-11-19", studentId: null, warning: null, signingId: null });
    mockEmailLetter.mockResolvedValue(NOTE);
    expect(await issueWorkspaceDocument("sunrise", { documentId: DOC, kind: "letter", title: "Relieving letter: Imran Khan", showFamily: false })).toEqual({
      ok: true,
      number: "NGPS/LT/2026-27/0001",
      issuedOn: "2026-11-19",
      warning: null,
      emailNote: NOTE,
    });
    expect(mockEmailLetter).toHaveBeenCalledWith(supabase, { schoolId: SCHOOL, issueId: ISSUE, today: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) });
  });

  it("a certificate about a child is never looked at for this email", async () => {
    setup();
    mockIssueDocument.mockResolvedValue({ ok: true, issueId: ISSUE, number: "GVPS/CT/2026-27/0007", issuedOn: "2026-11-03", studentId: CHILD, warning: null, signingId: null });
    await issueWorkspaceDocument("sunrise", { documentId: DOC, kind: "certificate", studentId: CHILD, title: "Bonafide certificate", showFamily: true });
    expect(mockEmailLetter).not.toHaveBeenCalled();
  });
});

describe("issueWorkspaceDocument", () => {
  it("issues as the person, in the address's school, and refreshes the document's page", async () => {
    const supabase = setup();
    mockIssueDocument.mockResolvedValue({ ok: true, issueId: ISSUE, number: "GVPS/CT/2026-27/0007", issuedOn: "2026-11-03", studentId: CHILD, warning: null });
    expect(
      await issueWorkspaceDocument("sunrise", { documentId: DOC.toUpperCase(), kind: "certificate", studentId: CHILD, title: "Bonafide certificate", showFamily: true }),
    ).toEqual({ ok: true, number: "GVPS/CT/2026-27/0007", issuedOn: "2026-11-03", warning: null });
    expect(mockStaffForAction).toHaveBeenCalledWith("sunrise");
    expect(mockIssueDocument).toHaveBeenCalledWith(
      supabase,
      { schoolId: SCHOOL, userId: USER, documentId: DOC, kind: "certificate", studentId: CHILD, title: "Bonafide certificate", showFamily: true, replaces: null },
      words.refusals.try_again,
    );
    expect(mockRevalidatePath).toHaveBeenCalledWith(`/sunrise/workspace/${DOC}`);
    // The child's page lists it too.
    expect(mockRevalidatePath).toHaveBeenCalledWith(`/sunrise/students/${CHILD}`);
  });

  it("passes on the copy a correction replaces, and refuses one it cannot read", async () => {
    const old = "aaaaaaaa-0000-4000-8000-0000000000f0";
    setup();
    mockIssueDocument.mockResolvedValue({ ok: true, issueId: ISSUE, number: "GVPS/CT/2026-27/0007", issuedOn: "2026-11-03", studentId: null, warning: null });
    await issueWorkspaceDocument("sunrise", { documentId: DOC, kind: "letter", title: "Letter", showFamily: false, replaces: old.toUpperCase() });
    expect(mockIssueDocument.mock.calls[0]![1]).toMatchObject({ replaces: old });
    expect(mockRevalidatePath).toHaveBeenCalledTimes(1);
    expect(await issueWorkspaceDocument("sunrise", { documentId: DOC, kind: "letter", title: "Letter", showFamily: false, replaces: "../x" })).toEqual({
      ok: false,
      error: ISSUE_WORDS.errors.gone,
    });
    expect(mockIssueDocument).toHaveBeenCalledTimes(1);
  });

  it("refuses an address it cannot read, or a signed-out person, before issuing anything", async () => {
    setup();
    expect(await issueWorkspaceDocument("sunrise", { documentId: "nope", kind: "certificate", title: "x", showFamily: true })).toEqual({ ok: false, error: ISSUE_WORDS.errors.gone });
    expect(await issueWorkspaceDocument("sunrise", { documentId: DOC, kind: "certificate", studentId: "../x", title: "x", showFamily: true })).toEqual({
      ok: false,
      error: ISSUE_WORDS.errors.child,
    });
    setup({}, null);
    expect(await issueWorkspaceDocument("sunrise", { documentId: DOC, kind: "certificate", title: "x", showFamily: true })).toEqual({ ok: false, error: words.signIn });
    mockStaffForAction.mockResolvedValue({ ok: false, refusal: "not_staff" });
    expect(await issueWorkspaceDocument("sunrise", { documentId: DOC, kind: "certificate", title: "x", showFamily: true })).toEqual({ ok: false, error: words.refusals.not_staff });
    expect(mockIssueDocument).not.toHaveBeenCalled();
  });

  it("shows only a ticked box as ticked, and passes a refusal on without refreshing", async () => {
    setup();
    mockIssueDocument.mockResolvedValue({ ok: false, error: ISSUE_WORDS.errors.noPrefix });
    expect(await issueWorkspaceDocument("sunrise", { documentId: DOC, kind: "letter", title: "x", showFamily: "yes" as unknown as boolean })).toEqual({
      ok: false,
      error: ISSUE_WORDS.errors.noPrefix,
    });
    expect(mockIssueDocument.mock.calls[0]![1]).toMatchObject({ showFamily: false, studentId: null });
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });
});

describe("showIssuedDocumentToFamily", () => {
  it("asks the database as the person, and refreshes the document's page", async () => {
    const supabase = setup({ "rpc.release_issued_document": { data: null } });
    expect(await showIssuedDocumentToFamily("sunrise", { issueId: ISSUE, documentId: DOC })).toEqual({ ok: true });
    expect(supabase.callsFor("rpc.release_issued_document").map((c) => c.args[0])).toEqual([{ p_issue: ISSUE }]);
    expect(mockRevalidatePath).toHaveBeenCalledWith(`/sunrise/workspace/${DOC}`);
  });

  it("from the child's page, refreshes the child's page too, and refuses an address it cannot read", async () => {
    const child = "aaaaaaaa-0000-4000-8000-0000000000c1";
    const supabase = setup({ "rpc.release_issued_document": { data: null } });
    expect(await showIssuedDocumentToFamily("sunrise", { issueId: ISSUE, documentId: null, studentId: child.toUpperCase() })).toEqual({ ok: true });
    expect(mockRevalidatePath).toHaveBeenCalledWith(`/sunrise/students/${child}`);
    expect(mockRevalidatePath).toHaveBeenCalledTimes(1);
    expect(await showIssuedDocumentToFamily("sunrise", { issueId: ISSUE, studentId: "../x" })).toEqual({ ok: false, error: ISSUE_WORDS.errors.gone });
    expect(supabase.callsFor("rpc.release_issued_document")).toHaveLength(1);
  });

  it("says who issues when the database refuses the person, what can't be shown, and \"try again\" for anything else", async () => {
    setup({ "rpc.release_issued_document": { error: { code: "42501", hint: "documents_not_issuer", message: "no" } } });
    expect(await showIssuedDocumentToFamily("sunrise", { issueId: ISSUE, documentId: DOC })).toEqual({ ok: false, error: ISSUE_WORDS.errors.notIssuer });
    setup({ "rpc.release_issued_document": { error: { code: "XX000", message: "down" } } });
    expect(await showIssuedDocumentToFamily("sunrise", { issueId: ISSUE, documentId: DOC })).toEqual({ ok: false, error: words.refusals.try_again });
    expect(await showIssuedDocumentToFamily("sunrise", { issueId: "nope", documentId: DOC })).toEqual({ ok: false, error: ISSUE_WORDS.errors.gone });
    expect(mockRevalidatePath).not.toHaveBeenCalled();
    // Shown already, or a report card: said so, and the page refreshed to show it.
    setup({ "rpc.release_issued_document": { error: { code: "P0001", hint: "documents_issue", message: "already" } } });
    expect(await showIssuedDocumentToFamily("sunrise", { issueId: ISSUE, documentId: DOC })).toEqual({ ok: false, error: ISSUE_WORDS.errors.cantShow });
    expect(mockRevalidatePath).toHaveBeenCalledWith(`/sunrise/workspace/${DOC}`);
  });
});
