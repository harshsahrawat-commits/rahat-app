import { beforeEach, describe, expect, it, vi } from "vitest";
import { FIRST_ADMISSION_WORDS as W } from "@/lib/admissions/first-admission-words";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

/**
 * The office's "Save" when it corrects a child's first admission (correctFirstAdmission, #1895), with Supabase and
 * "who is asking" mocked. Who may correct it, which days and Classes are allowed and what is kept are
 * correct_first_admission()'s answers, proven on a real database in the tenant-isolation suite ("the office corrects
 * a child's first admission from the admission register"); here: what the action sends it and how its answer
 * reaches the page.
 */

const { mockStaffForAction, mockRevalidatePath } = vi.hoisted(() => ({
  mockStaffForAction: vi.fn(),
  mockRevalidatePath: vi.fn(),
}));
vi.mock("@/lib/school/staff-actor", () => ({ staffForAction: mockStaffForAction }));
vi.mock("next/cache", () => ({ revalidatePath: mockRevalidatePath }));

import { correctFirstAdmission } from "./first-admission";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SCHOOL = id(1);
const SHARMA = id(2);
const AARAV = id(3);
const CLASS_I = id(4);
const CLASS_VI = id(5);

function setup(responses: MockResponses = {}) {
  const supabase = createMockSupabase({ user: { id: "user-sharma" }, responses });
  mockStaffForAction.mockResolvedValue({ ok: true, actor: { supabase, schoolId: SCHOOL, slug: "ngps", staffId: SHARMA, role: "office", fullName: "Kavita Sharma", codes: ["pupils.admit"] } });
  return supabase;
}
const sent = (supabase: ReturnType<typeof setup>) => supabase.callsFor("rpc.correct_first_admission").map((c) => c.args[0]);
const aarav = { studentId: AARAV, was: "2026-04-01", wasClassLevelId: CLASS_VI, admittedOn: "2019-04-04", classLevelId: CLASS_I, why: "  Admission register,   page 12 " };

beforeEach(() => {
  vi.clearAllMocks();
});

describe("Mrs Sharma (office) corrects Aarav's first admission from the admission register", () => {
  it("sends the day and Class the page showed, the day and Class she chose and her reason with its spaces tidied, and his page is drawn again", async () => {
    const supabase = setup({ "rpc.correct_first_admission": { data: { admitted_on: "2019-04-04" }, error: null } });
    expect(await correctFirstAdmission("ngps", aarav)).toEqual({ ok: true });
    expect(sent(supabase)).toEqual([
      { p_student: AARAV, p_was: "2026-04-01", p_was_class: CLASS_VI, p_admitted_on: "2019-04-04", p_class_level: CLASS_I, p_why: "Admission register, page 12" },
    ]);
    expect(mockRevalidatePath).toHaveBeenCalledWith(`/ngps/students/${AARAV}`);
  });

  it("puts each of the database's refusals in words, and draws nothing again", async () => {
    const cases: [string, string][] = [
      ["admission_not_allowed", W.errors.notAllowed],
      ["admission_changed", W.errors.changed],
      ["admission_after_today", W.errors.afterToday],
      ["admission_before_birth", W.errors.beforeBirth],
      ["admission_after_leaving", W.errors.afterLeaving],
      ["admission_after_first_place", W.errors.afterFirstPlace],
      ["admission_after_first_record", W.errors.afterFirstRecord],
      ["admission_class_needed", W.errors.classNeeded],
      ["admission_overlaps", W.errors.overlaps],
      ["admission_same", W.errors.same],
    ];
    for (const [hint, words] of cases) {
      setup({ "rpc.correct_first_admission": { data: null, error: { code: "23514", message: "refused", hint } } });
      expect(await correctFirstAdmission("ngps", aarav), hint).toEqual({ ok: false, error: words });
    }
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });

  it("answers a failure the database did not name with try again, and says so in the log", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    setup({ "rpc.correct_first_admission": { data: null, error: { code: "08006", message: "connection lost" } } });
    expect(await correctFirstAdmission("ngps", aarav)).toEqual({ ok: false, error: W.errors.tryAgain });
    expect(log).toHaveBeenCalled();
    log.mockRestore();
  });
});

describe("what the action sends for a first admission with no Class, and a reason with emoji", () => {
  it("sends no Class the page showed when Aarav's first admission names none, and counts a reason in characters, as the database does, so 114 characters with 100 emoji are not too long", async () => {
    const supabase = setup({ "rpc.correct_first_admission": { data: { admitted_on: "2019-04-04" }, error: null } });
    expect(await correctFirstAdmission("ngps", { ...aarav, wasClassLevelId: null })).toEqual({ ok: true });
    const emoji = "Register page " + "📘".repeat(100);
    expect([emoji.length, Array.from(emoji).length]).toEqual([214, 114]);
    expect(await correctFirstAdmission("ngps", { ...aarav, why: emoji })).toEqual({ ok: true });
    expect(sent(supabase).map((a) => (a as { p_was_class: string | null }).p_was_class)).toEqual([null, CLASS_VI]);
  });
});

describe("what the action refuses before it asks the database", () => {
  it("a reason that is only spaces, or longer than 200 characters, a day that is not a day and no Class", async () => {
    const supabase = setup();
    expect(await correctFirstAdmission("ngps", { ...aarav, why: "   " })).toEqual({ ok: false, error: W.errors.needsReason });
    expect(await correctFirstAdmission("ngps", { ...aarav, why: "x".repeat(201) })).toEqual({ ok: false, error: W.errors.needsReason });
    expect(await correctFirstAdmission("ngps", { ...aarav, wasClassLevelId: "Class VI" })).toEqual({ ok: false, error: W.errors.tryAgain });
    expect(await correctFirstAdmission("ngps", { ...aarav, admittedOn: "2019-02-30" })).toEqual({ ok: false, error: W.errors.dayNeeded });
    expect(await correctFirstAdmission("ngps", { ...aarav, classLevelId: "" })).toEqual({ ok: false, error: W.errors.classNeeded });
    expect(await correctFirstAdmission("ngps", { ...aarav, studentId: "aarav" })).toEqual({ ok: false, error: W.errors.tryAgain });
    expect(sent(supabase)).toEqual([]);
    expect(mockStaffForAction).not.toHaveBeenCalled();
  });

  it("someone who is not on the school's staff, or not signed in, is refused without asking the database", async () => {
    mockStaffForAction.mockResolvedValue({ ok: false, refusal: "not_staff" });
    expect(await correctFirstAdmission("ngps", aarav)).toEqual({ ok: false, error: W.errors.notAllowed });
    mockStaffForAction.mockResolvedValue({ ok: false, refusal: "sign_in" });
    expect(await correctFirstAdmission("ngps", aarav)).toEqual({ ok: false, error: W.errors.tryAgain });
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });
});
