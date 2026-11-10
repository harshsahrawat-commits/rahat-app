import { beforeEach, describe, expect, it, vi } from "vitest";
import { defaultKind } from "@/lib/permissions/catalogue";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

/**
 * Accepting an application, with Supabase and "who is asking" mocked. The
 * database's own rules (only "admit children" accepts, from the status the
 * page showed; the child, admission, place, family and the application's
 * new status saved together; links only to this school's guardians) are
 * proven in the tenant-isolation suite; here: the checks that come first,
 * what is sent, the duplicate step, and the refusals in words.
 */

const { mockTellClassTeacher, mockStaffForAction, mockRevalidatePath, mockToday, mockGiveSignIn } = vi.hoisted(() => ({
  mockTellClassTeacher: vi.fn(),
  mockStaffForAction: vi.fn(),
  mockRevalidatePath: vi.fn(),
  mockToday: vi.fn(),
  mockGiveSignIn: vi.fn(),
}));
vi.mock("@/lib/school/staff-actor", () => ({ staffForAction: mockStaffForAction }));
// The parent's sign-in has its own tests (lib/admissions/parent-sign-in.test.ts).
vi.mock("@/lib/admissions/parent-sign-in", () => ({ giveParentSignIn: mockGiveSignIn }));
vi.mock("next/cache", () => ({ revalidatePath: mockRevalidatePath }));
vi.mock("@/lib/admissions/tell-class-teacher", () => ({ tellClassTeacher: mockTellClassTeacher }));
vi.mock("@/lib/attendance/register", async (actual) => ({
  ...(await actual<typeof import("@/lib/attendance/register")>()),
  todayInIndia: mockToday,
}));

import { acceptApplication, type AcceptInput } from "./accept-application";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SCHOOL = id(1);
const APP = id(2);
const CLASS = id(3);
const SECTION = id(4);
const CHILD = id(5);
const OTHER = id(6);
const MOTHER = id(7);
const KNOWN = id(8);
const TODAY = "2026-10-05";

function setup(responses: MockResponses = {}, role = "office") {
  const supabase = createMockSupabase({ user: { id: "user-1" }, responses });
  mockStaffForAction.mockResolvedValue({
    ok: true,
    actor: { supabase, schoolId: SCHOOL, slug: "sunrise", staffId: id(9), role, fullName: "Omkar Office", codes: defaultKind(role)?.codes ?? [] },
  });
  return supabase;
}

const input = (over: Partial<AcceptInput> = {}): AcceptInput => ({
  from: "under_review",
  fullName: "  Anika   Test ",
  dateOfBirth: "2013-06-02",
  admissionNo: " DEV-007 ",
  classLevelId: CLASS,
  sectionId: SECTION,
  rollNo: "3",
  admittedOn: TODAY,
  links: [{ personId: MOTHER, guardianId: KNOWN }],
  differentFrom: [],
  ...over,
});

const accepted = { "rpc.accept_admission_application": { data: { student_id: CHILD, enrollment_id: id(10), guardian_ids: [id(11)], linked_guardian_ids: [KNOWN] } } };
const sentArgs = (supabase: ReturnType<typeof setup>, fn: string) => supabase.callsFor(`rpc.${fn}`)[0]?.args[0] as Record<string, unknown>;

const SIGNED_IN = { ok: true, kind: "created", email: "pooja@example.test", emailed: true };

beforeEach(() => {
  vi.clearAllMocks();
  mockToday.mockReturnValue(TODAY);
  mockGiveSignIn.mockResolvedValue(SIGNED_IN);
  mockTellClassTeacher.mockResolvedValue("sent");
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("acceptApplication", () => {
  it("accepts in one step, from the status the page showed, with the links the office kept", async () => {
    const supabase = setup(accepted);
    expect(await acceptApplication("sunrise", APP, input())).toEqual({ ok: true, id: CHILD, signIn: SIGNED_IN, teacher: "sent" });
    expect(mockStaffForAction).toHaveBeenCalledWith("sunrise");
    // Then the parent the family chose gets their sign-in (step 9).
    expect(mockGiveSignIn).toHaveBeenCalledWith(expect.objectContaining({ schoolId: SCHOOL }), APP);
    expect(sentArgs(supabase, "possible_same_child")).toEqual({
      p_school_id: SCHOOL,
      p_full_name: "Anika Test",
      p_date_of_birth: "2013-06-02",
      p_admission_no: "DEV-007",
    });
    expect(sentArgs(supabase, "accept_admission_application")).toEqual({
      p_application_id: APP,
      p_from: "under_review",
      p_full_name: "Anika Test",
      p_date_of_birth: "2013-06-02",
      p_admission_no: "DEV-007",
      p_class_level_id: CLASS,
      p_admitted_on: TODAY,
      p_section_id: SECTION,
      p_roll_no: "3",
      p_links: [{ person_id: MOTHER, guardian_id: KNOWN }],
    });
    expect(mockRevalidatePath).toHaveBeenCalledWith("/[school]", "layout");
    // The Section's Class teacher hears of the child (step 12).
    expect(mockTellClassTeacher).toHaveBeenCalledWith(expect.objectContaining({ schoolId: SCHOOL }), expect.objectContaining({ studentId: CHILD, sectionId: SECTION }));
  });

  it("admits into the Class only when no Section is chosen, and then sends no roll number", async () => {
    const supabase = setup(accepted);
    expect(await acceptApplication("sunrise", APP, input({ sectionId: null, links: [] }))).toEqual({ ok: true, id: CHILD, signIn: SIGNED_IN, teacher: null });
    const args = sentArgs(supabase, "accept_admission_application");
    expect(args).not.toHaveProperty("p_section_id");
    expect(args).not.toHaveProperty("p_roll_no");
    // No Section, no Class teacher to tell yet.
    expect(mockTellClassTeacher).not.toHaveBeenCalled();
    expect(args.p_links).toEqual([]);
  });

  it("checks the form before asking who is asking", async () => {
    setup(accepted);
    const refused = async (over: Partial<AcceptInput>, app = APP) => acceptApplication("sunrise", app, input(over));
    expect(await refused({}, "not-an-id")).toEqual({ ok: false, error: "This application is no longer here. Go back to Applications." });
    expect(await refused({ from: "declined" })).toEqual({ ok: false, error: "This application can't be accepted now. Go back to it and reload." });
    expect(await refused({ fullName: "  " })).toEqual({ ok: false, error: "Enter the child's name.", field: "fullName" });
    expect(await refused({ fullName: "A".repeat(81) })).toMatchObject({ ok: false, field: "fullName" });
    expect(await refused({ dateOfBirth: "2013-02-30" })).toMatchObject({ ok: false, field: "dateOfBirth" });
    expect(await refused({ dateOfBirth: "2026-10-06" })).toMatchObject({ ok: false, field: "dateOfBirth" });
    expect(await refused({ admissionNo: " " })).toMatchObject({ ok: false, field: "admissionNo" });
    expect(await refused({ classLevelId: "" })).toMatchObject({ ok: false, field: "classLevel" });
    expect(await refused({ admittedOn: "soon" })).toMatchObject({ ok: false, field: "admittedOn" });
    expect(await refused({ links: [{ personId: "x", guardianId: KNOWN }] })).toEqual({ ok: false, error: "The family's records have changed. Reload the page." });
    expect(mockStaffForAction).not.toHaveBeenCalled();
  });

  it("is only for whoever holds 'admit children': the admin and a teacher only see applications", async () => {
    for (const role of ["admin", "teacher"]) {
      const supabase = setup(accepted, role);
      expect(await acceptApplication("sunrise", APP, input())).toEqual({ ok: false, error: "Only staff who admit children can accept an application." });
      expect(supabase.calls).toHaveLength(0);
    }
    mockStaffForAction.mockResolvedValue({ ok: false, refusal: "try_again" });
    expect(await acceptApplication("sunrise", APP, input())).toEqual({ ok: false, error: "Couldn't reach Rahat just now. Try again in a moment." });
  });

  it("refuses an admission number another child has, by their name", async () => {
    const supabase = setup({
      ...accepted,
      "rpc.possible_same_child": {
        data: [{ student_id: OTHER, full_name: "Diya Test", admission_no: "dev-007", place: "4-A", left_on: null, same_number: true }],
      },
    });
    expect(await acceptApplication("sunrise", APP, input())).toEqual({
      ok: false,
      error: "That admission number already belongs to Diya Test.",
      field: "admissionNo",
    });
    expect(supabase.callsFor("rpc.accept_admission_application")).toHaveLength(0);
  });

  it("shows a child with the same name and date of birth, and accepts once the office says this one is different", async () => {
    const same = {
      "rpc.possible_same_child": {
        data: [{ student_id: OTHER, full_name: "Anika Test", admission_no: "DEV-002", place: "8-A", left_on: null, same_number: false }],
      },
    };
    const first = setup({ ...accepted, ...same });
    expect(await acceptApplication("sunrise", APP, input())).toEqual({
      ok: false,
      error: "This child may already be on the register",
      sameChildren: [{ id: OTHER, name: "Anika Test", admissionNo: "DEV-002", place: "8-A", leftOn: null }],
    });
    expect(first.callsFor("rpc.accept_admission_application")).toHaveLength(0);
    const second = setup({ ...accepted, ...same });
    expect(await acceptApplication("sunrise", APP, input({ differentFrom: [OTHER] }))).toEqual({ ok: true, id: CHILD, signIn: SIGNED_IN, teacher: "sent" });
    expect(second.callsFor("rpc.accept_admission_application")).toHaveLength(1);
  });

  it("keeps the child admitted when the sign-in can't be given, and says why", async () => {
    setup(accepted);
    mockGiveSignIn.mockResolvedValue({ ok: false, error: "Sign-ins can't be given just now. Try again later." });
    expect(await acceptApplication("sunrise", APP, input())).toEqual({
      ok: true,
      id: CHILD,
      signIn: { ok: false, error: "Sign-ins can't be given just now. Try again later." },
      teacher: "sent",
    });
    expect(mockRevalidatePath).toHaveBeenCalledWith("/[school]", "layout");
  });

  it("puts the database's refusals into words, with the field at fault", async () => {
    const refusedBy = async (error: { code?: string; hint?: string }) => {
      setup({ "rpc.accept_admission_application": { error } });
      return acceptApplication("sunrise", APP, input());
    };
    expect(await refusedBy({ code: "23514", hint: "application_moved" })).toEqual({
      ok: false,
      error: "Someone changed this application a moment ago. Go back to it and reload.",
    });
    expect(await refusedBy({ code: "23514", hint: "application_session" })).toMatchObject({ field: "section" });
    expect(await refusedBy({ code: "23514", hint: "family_invalid" })).toEqual({ ok: false, error: "The family's records have changed. Reload the page." });
    expect(await refusedBy({ code: "23505", hint: "admission_no_taken" })).toMatchObject({ field: "admissionNo" });
    expect(await refusedBy({ code: "23514", hint: "class_unknown" })).toMatchObject({ field: "classLevel" });
    expect(await refusedBy({ code: "23514", hint: "place_outside_session" })).toMatchObject({ field: "admittedOn" });
    expect(await refusedBy({ code: "42501", hint: "application_decide_not_allowed" })).toEqual({
      ok: false,
      error: "Only staff who admit children can accept an application.",
    });
    expect(await refusedBy({ code: "08006" })).toEqual({ ok: false, error: "Couldn't save. Try again in a moment." });
    expect(mockRevalidatePath).not.toHaveBeenCalled();
    // A refused accept gives no sign-in.
    expect(mockGiveSignIn).not.toHaveBeenCalled();
  });
});

describe("an entry Class's child, from the lists (step 21a)", () => {
  it("records the originals the office ticked, then admits", async () => {
    const supabase = setup(accepted);
    expect(await acceptApplication("sunrise", APP, input({ originals: ["distance", "girl_child"] }))).toMatchObject({ ok: true, id: CHILD });
    expect(sentArgs(supabase, "record_entry_originals")).toEqual({ p_application_id: APP, p_kinds: ["distance", "girl_child"] });
    const order = supabase.calls.filter((c) => c.table.startsWith("rpc.")).map((c) => c.table);
    expect(order.indexOf("rpc.record_entry_originals")).toBeLessThan(order.indexOf("rpc.accept_admission_application"));
  });

  it("records nothing for an ordinary application, and refuses a claim that can't be one", async () => {
    const supabase = setup(accepted);
    await acceptApplication("sunrise", APP, input());
    expect(supabase.callsFor("rpc.record_entry_originals")).toHaveLength(0);
    expect(await acceptApplication("sunrise", APP, input({ originals: ["DROP TABLE"] }))).toEqual({ ok: false, error: "Tick the original of every claim that earned points first." });
  });

  it("puts the lists' refusals into words, and admits nothing when the offer has closed", async () => {
    const words = async (fn: string, hint: string) => {
      const supabase = setup({ ...accepted, [`rpc.${fn}`]: { error: { code: "23514", hint } } });
      const result = await acceptApplication("sunrise", APP, input({ originals: ["distance"] }));
      return { result, accepted: supabase.callsFor("rpc.accept_admission_application").length };
    };
    expect(await words("accept_admission_application", "entry_admit_not_offered")).toMatchObject({
      result: { ok: false, error: "A child for the entry Classes is admitted only when offered a seat on a list that is up. Go back to the application." },
    });
    expect(await words("accept_admission_application", "entry_admit_originals")).toMatchObject({ result: { ok: false, error: "Tick the original of every claim that earned points first." } });
    expect(await words("record_entry_originals", "entry_offer_closed")).toEqual({
      result: { ok: false, error: "This offer isn't open any more. Go back to the application and reload." },
      accepted: 0,
    });
  });
});
