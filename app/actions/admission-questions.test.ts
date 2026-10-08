import { beforeEach, describe, expect, it, vi } from "vitest";
import { defaultKind } from "@/lib/permissions/catalogue";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

/**
 * Answering a family's question (docs/admissions.md, step 18), with the
 * staff check, the database and the email mocked: who may, what is checked
 * first, what is sent, the email after, and the database's refusals in words.
 * The database's own rules are proven in the tenant-isolation suite.
 */

const { mockStaffForAction, mockRevalidatePath, mockSend } = vi.hoisted(() => ({
  mockStaffForAction: vi.fn(),
  mockRevalidatePath: vi.fn(),
  mockSend: vi.fn(),
}));
vi.mock("@/lib/school/staff-actor", () => ({ staffForAction: mockStaffForAction }));
vi.mock("next/cache", () => ({ revalidatePath: mockRevalidatePath }));
vi.mock("@/lib/email/question-answered", () => ({ sendQuestionAnswered: mockSend }));

import { answerQuestion } from "./admission-questions";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const Q = id(5);

function as(kind: "office" | "teacher" | "admin", responses: MockResponses = {}) {
  const supabase = createMockSupabase({ user: { id: "u" }, responses });
  mockStaffForAction.mockResolvedValue({
    ok: true,
    actor: { supabase, schoolId: id(1), slug: "sunrise", staffId: id(9), role: kind, codes: defaultKind(kind)?.codes ?? [] },
  });
  return supabase;
}

const answered: MockResponses = {
  "admission_questions.select": { data: { application_id: id(7), question: "Why 50?", answer: "Rohini is 2 to 5 km away." } },
  "admission_applications.select": { data: { reference: "ADM-1", first_name: "Aarav", last_name: "Sharma", class_levels: { name: "Nursery" } } },
  "admission_application_people.select": { data: { full_name: "Neha Sharma", email: "neha@example.test" } },
  "schools.select": { data: { name: "Sunrise School" } },
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  mockSend.mockResolvedValue({ ok: true });
});

describe("answering a family's question", () => {
  it("whoever admits children answers; then the answer is emailed to the family", async () => {
    const supabase = as("office", answered);
    expect(await answerQuestion("sunrise", Q, "  Rohini is 2 to 5 km away.  ")).toEqual({ ok: true, emailed: true });
    expect(supabase.callsFor("rpc.answer_admission_question")[0]?.args[0]).toEqual({ p_question_id: Q, p_answer: "Rohini is 2 to 5 km away." });
    expect(mockSend).toHaveBeenCalledWith({
      to: "neha@example.test",
      parentName: "Neha Sharma",
      childName: "Aarav Sharma",
      school: "Sunrise School",
      className: "Nursery",
      reference: "ADM-1",
      question: "Why 50?",
      answer: "Rohini is 2 to 5 km away.",
    });
    // The register says whether the email went.
    expect(supabase.callsFor("rpc.note_admission_answer_email")[0]?.args[0]).toEqual({ p_question_id: Q, p_emailed: true });
    expect(mockRevalidatePath).toHaveBeenCalledWith("/[school]", "layout");
  });

  it("not the admin, who only sees, and not a teacher", async () => {
    for (const kind of ["admin", "teacher"] as const) {
      const supabase = as(kind, answered);
      expect(await answerQuestion("sunrise", Q, "An answer"), kind).toEqual({ ok: false, error: "Only the staff who admit children answer parents' questions." });
      expect(supabase.calls).toHaveLength(0);
    }
  });

  it("checks the answer before asking anyone", async () => {
    expect(await answerQuestion("sunrise", Q, "   ")).toEqual({ ok: false, error: "Write an answer of up to 2,000 characters." });
    expect(await answerQuestion("sunrise", Q, "x".repeat(2001))).toEqual({ ok: false, error: "Write an answer of up to 2,000 characters." });
    expect((await answerQuestion("sunrise", "not-an-id", "An answer")).ok).toBe(false);
    expect(mockStaffForAction).not.toHaveBeenCalled();
  });

  it("says so when the email couldn't go; the answer stays saved", async () => {
    mockSend.mockResolvedValue({ ok: false, skipped: true });
    const supabase = as("office", answered);
    expect(await answerQuestion("sunrise", Q, "An answer")).toEqual({ ok: true, emailed: false });
    expect(supabase.callsFor("rpc.note_admission_answer_email")[0]?.args[0]).toEqual({ p_question_id: Q, p_emailed: false });
    as("office", { ...answered, "admission_application_people.select": { data: null } });
    expect(await answerQuestion("sunrise", Q, "An answer")).toEqual({ ok: true, emailed: false });
  });

  it("puts the database's refusals into words", async () => {
    as("office", { "rpc.answer_admission_question": { error: { code: "23514", hint: "admission_question_answered" } } });
    expect(await answerQuestion("sunrise", Q, "An answer")).toEqual({ ok: false, error: "Someone answered this question a moment ago. Reload the page." });
    as("office", { "rpc.answer_admission_question": { error: { code: "08006" } } });
    expect(await answerQuestion("sunrise", Q, "An answer")).toEqual({ ok: false, error: "Couldn't save. Try again in a moment." });
    expect(mockSend).not.toHaveBeenCalled();
  });
});
