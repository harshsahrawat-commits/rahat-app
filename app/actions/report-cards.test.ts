import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";
import { CARD_JOURNEY_WORDS } from "@/lib/documents/card-journey";
import { DOCUMENTS_WORDS } from "@/lib/documents/words";

/**
 * Typing on a report card, sending a Section's cards to the principal, and
 * issuing a card or sending it back, and finding the issued cards to print,
 * as server actions, with Supabase and "who is asking" mocked: the address
 * is checked first, the person is read again before anything is done, each
 * runs as the person through its database function, and the page and the
 * school's pages are refreshed. Who may do each is the database's, proven in
 * the tenant-isolation suite.
 */

const { mockStaffForAction, mockRevalidatePath, mockIssueCard, mockReadCardsToPrint, mockSign, mockBucket } = vi.hoisted(() => ({
  mockStaffForAction: vi.fn(),
  mockRevalidatePath: vi.fn(),
  mockIssueCard: vi.fn(),
  mockReadCardsToPrint: vi.fn(),
  mockSign: vi.fn(),
  mockBucket: vi.fn(),
}));
vi.mock("@/lib/school/staff-actor", () => ({ staffForAction: mockStaffForAction }));
vi.mock("next/cache", () => ({ revalidatePath: mockRevalidatePath }));
// Issuing prints with the secret key; what it does is card-issuing.test.ts's.
vi.mock("@/lib/documents/card-issuing", () => ({ issueReportCard: mockIssueCard }));
// Finding the cards to print is cards-to-print.test.ts's; links are made with the secret key.
vi.mock("@/lib/documents/cards-to-print", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/documents/cards-to-print")>()),
  readCardsToPrint: mockReadCardsToPrint,
}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({ storage: { from: (bucket: string) => (mockBucket(bucket), { createSignedUrls: mockSign }) } }),
}));

import { PRINT_WORDS } from "@/lib/documents/cards-to-print";
import { WORKSPACE_BUCKET } from "@/lib/documents/rules";
import { issueReportCard, reportCardsToPrint, sendBackReportCard, sendReportCards, typeOnReportCard } from "./report-cards";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SCHOOL = id(1);
const USER = id(2);
const CHILD = id(3);
const TERM = id(4);
const SECTION = id(5);
const OTHER = id(6);
const e = CARD_JOURNEY_WORDS.errors;

function setup(responses: MockResponses = {}, user: { id: string } | null = { id: USER }) {
  const supabase = createMockSupabase({ user, responses });
  mockStaffForAction.mockResolvedValue({
    ok: true,
    actor: { supabase, schoolId: SCHOOL, slug: "sunrise", staffId: id(7), role: "teacher", fullName: "Meena Iyer", codes: [] },
  });
  return supabase;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("typeOnReportCard", () => {
  it("types as the person, place by place, and refreshes the page and the school's pages", async () => {
    const supabase = setup();
    expect(
      await typeOnReportCard("sunrise", { studentId: CHILD.toUpperCase(), termId: TERM.toUpperCase(), typed: { "words.child": " I like reading. " } }),
    ).toEqual({ ok: true, value: undefined });
    expect(mockStaffForAction).toHaveBeenCalledWith("sunrise");
    expect(supabase.callsFor("rpc.write_report_card_entry")[0]!.args[0]).toEqual({
      p_student: CHILD,
      p_term: TERM,
      p_field: "words.child",
      p_body: "I like reading.",
    });
    expect(mockRevalidatePath).toHaveBeenCalledWith("/sunrise/your-class/report-cards");
    expect(mockRevalidatePath).toHaveBeenCalledWith("/sunrise", "layout");
  });

  it("checks the address and the places before anyone is asked, and needs the person signed in", async () => {
    setup();
    expect(await typeOnReportCard("sunrise", { studentId: "nope", termId: TERM, typed: {} })).toEqual({ ok: false, error: e.term });
    expect(await typeOnReportCard("sunrise", { studentId: CHILD, termId: TERM, typed: { "words.class_teacher": "x" } })).toEqual({ ok: false, error: e.field });
    expect(mockStaffForAction).not.toHaveBeenCalled();
    const signedOut = setup({}, null);
    expect(await typeOnReportCard("sunrise", { studentId: CHILD, termId: TERM, typed: { "words.child": "x" } })).toEqual({
      ok: false,
      error: DOCUMENTS_WORDS.signIn,
    });
    expect(signedOut.callsFor("rpc.write_report_card_entry")).toHaveLength(0);
  });
});

describe("sendReportCards", () => {
  it("sends as the person, with the children and the note, and answers how many went", async () => {
    const supabase = setup({ "rpc.send_report_cards": { data: 2 } });
    expect(
      await sendReportCards("sunrise", { sectionId: SECTION, termId: TERM, studentIds: [CHILD.toUpperCase(), OTHER], note: "All checked" }),
    ).toEqual({ ok: true, value: 2 });
    expect(supabase.callsFor("rpc.send_report_cards")[0]!.args[0]).toEqual({
      p_section: SECTION,
      p_term: TERM,
      p_students: [CHILD, OTHER],
      p_note: "All checked",
    });
    expect(mockRevalidatePath).toHaveBeenCalledWith("/sunrise/your-class/report-cards");
  });

  it("checks every id before anyone is asked, and refreshes after a refusal too", async () => {
    setup();
    expect(await sendReportCards("sunrise", { sectionId: "x", termId: TERM, studentIds: [CHILD] })).toEqual({ ok: false, error: e.term });
    expect(await sendReportCards("sunrise", { sectionId: SECTION, termId: TERM, studentIds: [CHILD, "x"] })).toEqual({ ok: false, error: e.notInSection });
    expect(mockStaffForAction).not.toHaveBeenCalled();
    setup({ "rpc.send_report_cards": { data: null, error: { code: "42501", hint: "documents_not_class_teacher", message: "refused" } } });
    expect(await sendReportCards("sunrise", { sectionId: SECTION, termId: TERM, studentIds: [CHILD] })).toEqual({ ok: false, error: e.notClassTeacher });
    expect(mockRevalidatePath).toHaveBeenCalledWith("/sunrise/your-class/report-cards");
  });
});

describe("issueReportCard", () => {
  it("issues as the person who is signed in, today in India, and answers the number and the card it replaced", async () => {
    const supabase = setup();
    mockIssueCard.mockResolvedValue({ ok: true, issueId: id(9), number: "DPS/RC/2026-27/0002", replaced: "DPS/RC/2026-27/0001", shown: false });
    expect(await issueReportCard("sunrise", { sectionId: SECTION.toUpperCase(), studentId: CHILD, termId: TERM })).toEqual({
      ok: true,
      value: { number: "DPS/RC/2026-27/0002", replaced: "DPS/RC/2026-27/0001", shown: false },
    });
    const [db, input, couldnt] = mockIssueCard.mock.calls[0]!;
    expect(db).toBe(supabase);
    expect(input).toMatchObject({ schoolId: SCHOOL, userId: USER, sectionId: SECTION, studentId: CHILD, termId: TERM });
    expect(input.today).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(couldnt).toBe(DOCUMENTS_WORDS.refusals.try_again);
    expect(mockRevalidatePath).toHaveBeenCalledWith("/sunrise/report-cards", "layout");
    expect(mockRevalidatePath).toHaveBeenCalledWith("/sunrise", "layout");
  });

  it("checks the address before anyone is asked, needs the person signed in, and passes on a refusal", async () => {
    setup();
    expect(await issueReportCard("sunrise", { sectionId: SECTION, studentId: "x", termId: TERM })).toEqual({ ok: false, error: e.term });
    expect(mockStaffForAction).not.toHaveBeenCalled();
    setup({}, null);
    expect(await issueReportCard("sunrise", { sectionId: SECTION, studentId: CHILD, termId: TERM })).toEqual({ ok: false, error: DOCUMENTS_WORDS.signIn });
    expect(mockIssueCard).not.toHaveBeenCalled();
    setup();
    mockIssueCard.mockResolvedValue({ ok: false, error: "Refused." });
    expect(await issueReportCard("sunrise", { sectionId: SECTION, studentId: CHILD, termId: TERM })).toEqual({ ok: false, error: "Refused." });
  });
});

describe("sendBackReportCard", () => {
  it("sends the card back as the person, with the note, and refreshes the pages", async () => {
    const supabase = setup();
    expect(await sendBackReportCard("sunrise", { requestId: OTHER.toUpperCase(), reply: "Add the child's words" })).toEqual({ ok: true, value: undefined });
    expect(supabase.callsFor("rpc.send_back_report_card")[0]!.args[0]).toEqual({ p_request: OTHER, p_reply: "Add the child's words" });
    expect(mockRevalidatePath).toHaveBeenCalledWith("/sunrise/your-class/report-cards");
  });

  it("checks the address before anyone is asked", async () => {
    setup();
    expect(await sendBackReportCard("sunrise", { requestId: "x", reply: "Fix it" })).toEqual({ ok: false, error: e.gone });
    expect(mockStaffForAction).not.toHaveBeenCalled();
  });
});

describe("reportCardsToPrint", () => {
  const found = {
    title: "Report cards for 4-A, Term II",
    cards: [
      { number: "DPS/RC/2026-27/0005", path: "s/issued/c5.pdf" },
      { number: "DPS/RC/2026-27/0003", path: "s/issued/c3.pdf" },
    ],
  };

  function issuer(role = "principal", codes = ["reports.issue"], user: { id: string } | null = { id: USER }) {
    const supabase = createMockSupabase({ user, responses: {} });
    mockStaffForAction.mockResolvedValue({ ok: true, actor: { supabase, schoolId: SCHOOL, slug: "sunrise", staffId: id(7), role, fullName: "Anita Rao", codes } });
    return supabase;
  }

  it("links each card in roll-number order, for five minutes, and changes nothing", async () => {
    issuer();
    mockReadCardsToPrint.mockResolvedValue(found);
    // The links come back in any order; each is matched to its card by its path.
    mockSign.mockResolvedValue({
      data: [
        { path: "s/issued/c3.pdf", signedUrl: "https://x/c3", error: null },
        { path: "s/issued/c5.pdf", signedUrl: "https://x/c5", error: null },
      ],
      error: null,
    });
    expect(await reportCardsToPrint("sunrise", { sectionId: SECTION.toUpperCase(), termId: TERM.toUpperCase() })).toEqual({
      ok: true,
      value: { title: "Report cards for 4-A, Term II", links: ["https://x/c5", "https://x/c3"] },
    });
    expect(mockReadCardsToPrint.mock.calls[0]![1]).toEqual({ sectionId: SECTION, termId: TERM, today: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) });
    expect(mockBucket).toHaveBeenCalledWith(WORKSPACE_BUCKET);
    expect(mockSign).toHaveBeenCalledWith(["s/issued/c5.pdf", "s/issued/c3.pdf"], 300);
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });

  it("is the admin's too, and nobody else's", async () => {
    issuer("admin", []);
    mockReadCardsToPrint.mockResolvedValue({ ...found, cards: [found.cards[0]!] });
    mockSign.mockResolvedValue({ data: [{ path: "s/issued/c5.pdf", signedUrl: "https://x/c5", error: null }], error: null });
    expect((await reportCardsToPrint("sunrise", { sectionId: SECTION, termId: TERM })).ok).toBe(true);
    vi.clearAllMocks();
    issuer("teacher", ["pupils.view"]);
    expect(await reportCardsToPrint("sunrise", { sectionId: SECTION, termId: TERM })).toEqual({ ok: false, error: PRINT_WORDS.notIssuer });
    expect(mockReadCardsToPrint).not.toHaveBeenCalled();
    expect(mockSign).not.toHaveBeenCalled();
  });

  it("checks the address before anyone is asked, and needs the person signed in", async () => {
    issuer();
    expect(await reportCardsToPrint("sunrise", { sectionId: "nope", termId: TERM })).toEqual({ ok: false, error: PRINT_WORDS.gone });
    expect(mockStaffForAction).not.toHaveBeenCalled();
    issuer("principal", ["reports.issue"], null);
    expect(await reportCardsToPrint("sunrise", { sectionId: SECTION, termId: TERM })).toEqual({ ok: false, error: DOCUMENTS_WORDS.signIn });
    expect(mockReadCardsToPrint).not.toHaveBeenCalled();
  });

  it("says so when the class is out of reach or has no card issued, and makes no links", async () => {
    issuer();
    mockReadCardsToPrint.mockResolvedValueOnce(null);
    expect(await reportCardsToPrint("sunrise", { sectionId: SECTION, termId: TERM })).toEqual({ ok: false, error: PRINT_WORDS.gone });
    mockReadCardsToPrint.mockResolvedValueOnce({ ...found, cards: [] });
    expect(await reportCardsToPrint("sunrise", { sectionId: SECTION, termId: TERM })).toEqual({ ok: false, error: PRINT_WORDS.none });
    expect(mockSign).not.toHaveBeenCalled();
  });

  it("gives nothing when a read fails or a card's link can't be made", async () => {
    issuer();
    mockReadCardsToPrint.mockRejectedValueOnce(new Error("boom"));
    expect(await reportCardsToPrint("sunrise", { sectionId: SECTION, termId: TERM })).toEqual({ ok: false, error: PRINT_WORDS.failed });
    mockReadCardsToPrint.mockResolvedValue(found);
    mockSign.mockResolvedValueOnce({ data: null, error: { message: "storage down" } });
    expect(await reportCardsToPrint("sunrise", { sectionId: SECTION, termId: TERM })).toEqual({ ok: false, error: PRINT_WORDS.failed });
    mockSign.mockResolvedValueOnce({
      data: [
        { path: "s/issued/c5.pdf", signedUrl: "https://x/c5", error: null },
        { path: "s/issued/c3.pdf", signedUrl: "", error: "Object not found" },
      ],
      error: null,
    });
    expect(await reportCardsToPrint("sunrise", { sectionId: SECTION, termId: TERM })).toEqual({ ok: false, error: PRINT_WORDS.failed });
  });
});
