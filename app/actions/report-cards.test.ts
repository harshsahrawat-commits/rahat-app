import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";
import { CARD_JOURNEY_WORDS } from "@/lib/documents/card-journey";
import { DOCUMENTS_WORDS } from "@/lib/documents/words";

/**
 * Typing on a report card and sending a Section's cards to the principal,
 * as server actions, with Supabase and "who is asking" mocked: the address
 * is checked first, the person is read again before anything is done, each
 * runs as the person through its database function, and the page and the
 * school's pages are refreshed. Who may do each is the database's, proven in
 * the tenant-isolation suite.
 */

const { mockStaffForAction, mockRevalidatePath } = vi.hoisted(() => ({
  mockStaffForAction: vi.fn(),
  mockRevalidatePath: vi.fn(),
}));
vi.mock("@/lib/school/staff-actor", () => ({ staffForAction: mockStaffForAction }));
vi.mock("next/cache", () => ({ revalidatePath: mockRevalidatePath }));

import { sendReportCards, typeOnReportCard } from "./report-cards";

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
