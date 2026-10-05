import { beforeEach, describe, expect, it, vi } from "vitest";
import { defaultKind } from "@/lib/permissions/catalogue";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

/**
 * The office's decisions, with Supabase, "who is asking" and the email
 * mocked. The database's own rules (who may, the steps, the history) are
 * proven in the tenant-isolation suite; here: who may, the checks that come
 * first, what is asked of the database, the email, and refusals in words.
 */

const { mockStaffForAction, mockRevalidatePath, mockSendDecisionEmail } = vi.hoisted(() => ({
  mockStaffForAction: vi.fn(),
  mockRevalidatePath: vi.fn(),
  mockSendDecisionEmail: vi.fn(),
}));
vi.mock("@/lib/school/staff-actor", () => ({ staffForAction: mockStaffForAction }));
vi.mock("next/cache", () => ({ revalidatePath: mockRevalidatePath }));
vi.mock("@/lib/email/application-decision", () => ({ sendDecisionEmail: mockSendDecisionEmail }));

import { decideApplication, saveTestResult } from "./admission-decisions";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SCHOOL = id(1);
const APP = id(2);

const FOR_EMAIL: MockResponses = {
  "admission_applications.select": { data: { reference: "ADM-5EED-0001", first_name: "Anaya", last_name: "Kapoor", session_id: id(3), class_level_id: id(4) } },
  "admission_application_people.select": { data: { full_name: "Ritika Kapoor", email: "ritika@example.test" } },
  "schools.select": { data: { name: "Sunrise School" } },
  "academic_sessions.select": { data: { name: "2026-27" } },
  "class_levels.select": { data: { name: "Class VIII" } },
};

function setup(responses: MockResponses = {}, role = "office") {
  const supabase = createMockSupabase({ user: { id: "user-1" }, responses: { ...FOR_EMAIL, ...responses } });
  mockStaffForAction.mockResolvedValue({
    ok: true,
    actor: { supabase, schoolId: SCHOOL, slug: "sunrise", staffId: id(9), role, fullName: "Omkar", codes: defaultKind(role)?.codes ?? [] },
  });
  return supabase;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  mockSendDecisionEmail.mockResolvedValue({ ok: true });
});

describe("who decides on an application", () => {
  it("is whoever holds admit children; the admin and a teacher only see", async () => {
    setup({}, "office");
    expect(await decideApplication("sunrise", APP, "submitted", "under_review", "")).toEqual({ ok: true, emailedTo: null, emailFailed: false });
    for (const role of ["admin", "teacher"]) {
      const supabase = setup({}, role);
      expect(await decideApplication("sunrise", APP, "submitted", "under_review", "")).toEqual({
        ok: false,
        error: "Only staff who admit children decide on applications.",
      });
      expect(supabase.calls).toHaveLength(0);
    }
  });
});

describe("decideApplication", () => {
  it("refuses a step that isn't open, and a long note, before asking the database", async () => {
    setup();
    expect(await decideApplication("sunrise", APP, "under_review", "offered", "")).toMatchObject({ ok: false, error: expect.stringMatching(/isn't open/) });
    expect(await decideApplication("sunrise", APP, "submitted", "declined", "x".repeat(501))).toMatchObject({ field: "note" });
    expect(await decideApplication("sunrise", "not-an-id", "submitted", "declined", "")).toMatchObject({ ok: false });
    expect(mockStaffForAction).not.toHaveBeenCalled();
  });

  it("declines from the status it was read at, with the note tidied, and emails the family", async () => {
    const supabase = setup();
    const r = await decideApplication("sunrise", APP, "under_review", "declined", "  The Class   is full. ");
    expect(r).toEqual({ ok: true, emailedTo: "ritika@example.test", emailFailed: false });
    const rpc = supabase.callsFor("rpc.decide_admission_application")[0]!;
    expect(rpc.args[0]).toEqual({ p_application_id: APP, p_from: "under_review", p_to: "declined", p_note: "The Class is full." });
    expect(mockSendDecisionEmail).toHaveBeenCalledWith("declined", {
      to: "ritika@example.test",
      parentName: "Ritika Kapoor",
      childName: "Anaya Kapoor",
      school: "Sunrise School",
      className: "Class VIII",
      sessionName: "2026-27",
      reference: "ADM-5EED-0001",
      reason: "The Class is full.",
    });
    expect(mockRevalidatePath).toHaveBeenCalledWith("/[school]", "layout");
  });

  it("offers a seat by email, and says when the email couldn't go", async () => {
    setup();
    mockSendDecisionEmail.mockResolvedValue({ ok: false, skipped: true });
    expect(await decideApplication("sunrise", APP, "waiting_list", "offered", "")).toEqual({ ok: true, emailedTo: null, emailFailed: true });
    expect(mockSendDecisionEmail.mock.calls[0]![0]).toBe("offered");
  });

  it("puts the database's refusals into words", async () => {
    setup({ "rpc.decide_admission_application": { error: { hint: "application_moved", code: "23514" } } });
    expect(await decideApplication("sunrise", APP, "submitted", "under_review", "")).toEqual({
      ok: false,
      error: "Someone changed this application a moment ago. Reload the page to see it.",
    });
    setup({ "rpc.decide_admission_application": { error: { hint: "application_decide_not_allowed", code: "42501" } } });
    expect(await decideApplication("sunrise", APP, "submitted", "under_review", "")).toMatchObject({ error: expect.stringMatching(/^Only staff/) });
    setup({ "rpc.decide_admission_application": { error: { code: "08006", message: "down" } } });
    expect(await decideApplication("sunrise", APP, "submitted", "under_review", "")).toMatchObject({ error: "Couldn't save. Try again in a moment." });
    expect(mockSendDecisionEmail).not.toHaveBeenCalled();
  });
});

describe("saveTestResult", () => {
  it("records the result tidied, refuses one too long, and says when the Class has no test", async () => {
    const supabase = setup();
    expect(await saveTestResult("sunrise", APP, "  62 / 100 ")).toEqual({ ok: true, emailedTo: null, emailFailed: false });
    expect(supabase.callsFor("rpc.record_application_test_result")[0]!.args[0]).toEqual({ p_application_id: APP, p_result: "62 / 100" });
    expect(await saveTestResult("sunrise", APP, "x".repeat(201))).toMatchObject({ field: "result" });
    setup({ "rpc.record_application_test_result": { error: { hint: "application_no_test", code: "23514" } } });
    expect(await saveTestResult("sunrise", APP, "62/100")).toMatchObject({ error: "Only Classes IX and XI have an admission test." });
  });
});
