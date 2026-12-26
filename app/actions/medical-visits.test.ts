import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

/**
 * Writing, finishing and marking a visit to the medical room, with the staff
 * check and the database mocked: what is sent, and every refusal in words. Who
 * may write, and every rule of a visit, are proven on a real database in the
 * tenant-isolation suite (20261223200000).
 */

const { mockStaffForAction, mockRevalidatePath } = vi.hoisted(() => ({ mockStaffForAction: vi.fn(), mockRevalidatePath: vi.fn() }));
vi.mock("@/lib/school/staff-actor", () => ({ staffForAction: mockStaffForAction }));
vi.mock("next/cache", () => ({ revalidatePath: mockRevalidatePath }));

import { addMedicalVisit, finishMedicalVisit, markVisitWrong, type NewVisit } from "./medical-visits";

const SCHOOL = "00000000-0000-4000-8000-000000000001";
const AARAV = "00000000-0000-4000-8000-000000000007";
const VISIT = "00000000-0000-4000-8000-000000000070";
const headache: NewVisit = { studentId: AARAV, reason: "headache", details: "", given: " Water and a rest ", cameAt: "", outcome: "back_to_class", leftAt: "", tellFamily: true, key: "00000000-0000-4000-8000-0000000000AA" };

function asNurse(responses: MockResponses = {}) {
  const supabase = createMockSupabase({
    user: { id: "u" },
    responses: {
      "students.select": { data: { id: AARAV } },
      "medical_visits.select": { data: { id: VISIT, student_id: AARAV, came_on: "2026-12-21" } },
      ...responses,
    },
  });
  mockStaffForAction.mockResolvedValue({ ok: true, actor: { supabase, schoolId: SCHOOL, slug: "sunrise", staffId: "st", role: "custom", codes: [] } });
  return supabase;
}
const sent = (supabase: ReturnType<typeof asNurse>, fn: string) => supabase.callsFor(`rpc.${fn}`).map((c) => c.args[0]);

beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2026-12-22T05:10:00Z"), toFake: ["Date"] });
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("Ms Joseph (nurse) writes Aarav's visit", () => {
  it("sends the headache, the water and the rest, back to class now, with the family told, and redraws both pages", async () => {
    const supabase = asNurse();
    expect(await addMedicalVisit("sunrise", headache)).toEqual({ ok: true });
    expect(mockStaffForAction).toHaveBeenCalledWith("sunrise");
    expect(supabase.callsFor("students")).toContainEqual(expect.objectContaining({ method: "eq", args: ["school_id", SCHOOL] }));
    expect(sent(supabase, "add_medical_visit")).toEqual([
      { p_student: AARAV, p_reason: "headache", p_details: null, p_given: "Water and a rest", p_came_at: null, p_outcome: "back_to_class", p_left_at: null, p_tell_family: true, p_key: "00000000-0000-4000-8000-0000000000aa" },
    ]);
    expect(mockRevalidatePath.mock.calls).toEqual([["/sunrise/medical-room"], [`/sunrise/students/${AARAV}`]]);
  });

  it("writes this morning's visit in the afternoon with its own times, in India's day", async () => {
    const supabase = asNurse();
    await addMedicalVisit("sunrise", { ...headache, cameAt: "09:15", leftAt: "09:40" });
    expect(sent(supabase, "add_medical_visit")[0]).toMatchObject({ p_came_at: "2026-12-22T09:15:00+05:30", p_left_at: "2026-12-22T09:40:00+05:30" });
  });

  it("leaves the visit open while he is still there, whatever time was typed for leaving", async () => {
    const supabase = asNurse();
    await addMedicalVisit("sunrise", { ...headache, outcome: "", leftAt: "10:50" });
    expect(sent(supabase, "add_medical_visit")[0]).toMatchObject({ p_outcome: null, p_left_at: null });
  });

  it("a private visit is sent as not told to the family, and so is one whose tick did not arrive", async () => {
    let supabase = asNurse();
    await addMedicalVisit("sunrise", { ...headache, tellFamily: false });
    expect(sent(supabase, "add_medical_visit")[0]).toMatchObject({ p_tell_family: false });
    supabase = asNurse();
    await addMedicalVisit("sunrise", { ...headache, tellFamily: undefined as unknown as boolean });
    expect(sent(supabase, "add_medical_visit")[0]).toMatchObject({ p_tell_family: false });
  });

  it("says the family is told of every visit when the school does not allow this child a private one, or stopped while the form was open", async () => {
    asNurse({ "rpc.add_medical_visit": { error: { code: "22023", message: "x", hint: "tell_family" } } });
    expect(await addMedicalVisit("sunrise", { ...headache, tellFamily: false })).toEqual({
      ok: false,
      error: "This child's family is told of every visit. Tick Tell family, then save.",
    });
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });

  it("sends the form's own key, so a second press after the Wi-Fi dropped is one visit, and says so when something was changed in between", async () => {
    asNurse({ "rpc.add_medical_visit": { error: { code: "23505", message: "x", hint: "saved" } } });
    expect(await addMedicalVisit("sunrise", { ...headache, given: "Paracetamol, 10 ml" })).toEqual({
      ok: false,
      error: "This visit was already saved, before your last change. Reload the page to see it.",
    });
    const supabase = asNurse();
    expect((await addMedicalVisit("sunrise", { ...headache, key: "" })).ok).toBe(false);
    expect(sent(supabase, "add_medical_visit")).toEqual([]);
  });

  it("asks for the reason, for words with Other, and for real times, before asking who is asking", async () => {
    expect(await addMedicalVisit("sunrise", { ...headache, reason: "" })).toEqual({ ok: false, error: "Choose why the child came." });
    expect(await addMedicalVisit("sunrise", { ...headache, reason: "other", details: "  " })).toEqual({ ok: false, error: "Write what the child came for, up to 500 letters." });
    expect(await addMedicalVisit("sunrise", { ...headache, given: "x".repeat(501) })).toEqual({ ok: false, error: "Write what was given, up to 500 letters." });
    expect(await addMedicalVisit("sunrise", { ...headache, outcome: "gone" })).toEqual({ ok: false, error: "Choose Back to class or Sent home." });
    expect(await addMedicalVisit("sunrise", { ...headache, cameAt: "25:00" })).toEqual({ ok: false, error: "The time the child came must be today and not later than now." });
    expect(mockStaffForAction).not.toHaveBeenCalled();
  });

  it("refuses a child of another school, and one who has left, in the same words", async () => {
    const words = "A visit can be written only while the child is at the school. For an older visit, add a dated note on the child's page.";
    asNurse({ "students.select": { data: null } });
    expect(await addMedicalVisit("sunrise", headache)).toEqual({ ok: false, error: words });
    asNurse({ "rpc.add_medical_visit": { error: { code: "42501", message: "no" } } });
    expect(await addMedicalVisit("sunrise", headache)).toEqual({ ok: false, error: words });
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });

  it("says he is already there when another nurse wrote it first, and try again when the database fails", async () => {
    const open = "This child is already in the medical room. Finish that visit first.";
    asNurse({ "rpc.add_medical_visit": { error: { code: "23505", message: "x", hint: "open" } } });
    expect(await addMedicalVisit("sunrise", headache)).toEqual({ ok: false, error: open });
    asNurse({ "rpc.add_medical_visit": { error: { code: "23505", message: "medical_visits_one_open_a_day" } } });
    expect(await addMedicalVisit("sunrise", headache)).toEqual({ ok: false, error: open });
    asNurse({ "rpc.add_medical_visit": { error: { code: "08006", message: "down" } } });
    expect(await addMedicalVisit("sunrise", headache)).toEqual({ ok: false, error: "Couldn't save right now. Try again in a moment." });
    mockStaffForAction.mockResolvedValueOnce({ ok: false, refusal: "sign_in" });
    expect(await addMedicalVisit("sunrise", headache)).toEqual({ ok: false, error: "Sign in again." });
  });
});

describe("Ms Joseph is Kabir's mother, and Ms Thomas (nurse) has kept his visit from the family and not finished it", () => {
  const refusals = [{ code: "23505", message: "x", hint: "open" }, { code: "23505", message: "medical_visits_one_open_a_day" }];

  it("saving a visit of his as Still here is refused in words that say nothing of the one she can't read", async () => {
    for (const error of refusals) {
      const supabase = asNurse({ "rpc.add_medical_visit": { error }, "medical_visits.select": { data: null } });
      expect(await addMedicalVisit("sunrise", { ...headache, outcome: "" })).toEqual({
        ok: false,
        error: "Couldn't save this visit as Still here. Choose Back to class or Sent home, or ask a colleague in the medical room to write it.",
      });
      // Asked as herself, for the visit in the way: his, of today, not finished and not a wrong entry.
      const asked = supabase.callsFor("medical_visits");
      for (const [method, args] of [
        ["eq", ["school_id", SCHOOL]],
        ["eq", ["student_id", AARAV]],
        ["eq", ["came_on", "2026-12-22"]],
        ["is", ["outcome", null]],
        ["is", ["in_error_at", null]],
      ] as const) {
        expect(asked).toContainEqual(expect.objectContaining({ method, args }));
      }
    }
  });

  it("when Rahat can't tell whether she reads it, it says only to try again", async () => {
    asNurse({ "rpc.add_medical_visit": { error: refusals[0] }, "medical_visits.select": { error: { code: "08006", message: "down" } } });
    expect(await addMedicalVisit("sunrise", { ...headache, outcome: "" })).toEqual({ ok: false, error: "Couldn't save right now. Try again in a moment." });
  });
});

describe("Ms Joseph finishes a visit, or marks it a wrong entry", () => {
  it("sends Kabir home at 11:40 on the visit's own day, which may be yesterday's nobody finished", async () => {
    const supabase = asNurse();
    expect(await finishMedicalVisit("sunrise", { visitId: VISIT, outcome: "sent_home", given: "Paracetamol, 5 ml", leftAt: "11:40" })).toEqual({ ok: true });
    expect(supabase.callsFor("medical_visits")).toContainEqual(expect.objectContaining({ method: "eq", args: ["school_id", SCHOOL] }));
    expect(sent(supabase, "finish_medical_visit")).toEqual([
      { p_visit: VISIT, p_outcome: "sent_home", p_given: "Paracetamol, 5 ml", p_left_at: "2026-12-21T11:40:00+05:30" },
    ]);
  });

  it("asks how the visit ended, and says when it is already finished", async () => {
    expect(await finishMedicalVisit("sunrise", { visitId: VISIT, outcome: "", given: "", leftAt: "" })).toEqual({ ok: false, error: "Choose Back to class or Sent home." });
    asNurse({ "rpc.finish_medical_visit": { error: { code: "55000", message: "x", hint: "finished" } } });
    expect(await finishMedicalVisit("sunrise", { visitId: VISIT, outcome: "back_to_class", given: "", leftAt: "" })).toEqual({
      ok: false,
      error: "This visit is already finished. Reload the page to see it.",
    });
  });

  it("marks a visit written on the wrong child, and refuses the admin and a visit of another school", async () => {
    const supabase = asNurse();
    expect(await markVisitWrong("sunrise", { visitId: VISIT })).toEqual({ ok: true });
    expect(sent(supabase, "medical_visit_in_error")).toEqual([{ p_visit: VISIT }]);
    asNurse({ "rpc.medical_visit_in_error": { error: { code: "42501", message: "no" } } });
    expect(await markVisitWrong("sunrise", { visitId: VISIT })).toEqual({ ok: false, error: "Only the medical room writes a child's visit." });
    const other = asNurse({ "medical_visits.select": { data: null } });
    expect(await markVisitWrong("sunrise", { visitId: VISIT })).toEqual({ ok: false, error: "Only the medical room writes a child's visit." });
    expect(sent(other, "medical_visit_in_error")).toEqual([]);
  });
});
