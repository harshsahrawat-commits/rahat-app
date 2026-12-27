import { beforeEach, describe, expect, it, vi } from "vitest";
import { defaultKind } from "@/lib/permissions/catalogue";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

/**
 * Admitting a child, with Supabase and "who is asking" mocked. The database's
 * own rules (only "admit children" writes; the child, admission, place and
 * family saved together; the duplicate check answering the office alone) are
 * proven in the tenant-isolation suite; here: the checks that come first,
 * what is sent, the duplicate step, parents the school already has, the
 * parent's sign-in after admitting (step 9b; the work itself is tested in
 * lib/admissions/parent-sign-in.test.ts), and the refusals in words.
 */

const { mockTellClassTeacher, mockStaffForAction, mockRevalidatePath, mockToday, mockReadKnownParents, mockGiveSignIn } = vi.hoisted(() => ({
  mockTellClassTeacher: vi.fn(),
  mockStaffForAction: vi.fn(),
  mockRevalidatePath: vi.fn(),
  mockToday: vi.fn(),
  mockReadKnownParents: vi.fn(),
  mockGiveSignIn: vi.fn(),
}));
vi.mock("@/lib/school/staff-actor", () => ({ staffForAction: mockStaffForAction }));
vi.mock("@/lib/admissions/known-parents", () => ({ readKnownParents: mockReadKnownParents }));
vi.mock("@/lib/admissions/parent-sign-in", () => ({ giveSignInOnAdmission: mockGiveSignIn }));
vi.mock("next/cache", () => ({ revalidatePath: mockRevalidatePath }));
vi.mock("@/lib/admissions/tell-class-teacher", () => ({ tellClassTeacher: mockTellClassTeacher }));
vi.mock("@/lib/attendance/register", async (actual) => ({
  ...(await actual<typeof import("@/lib/attendance/register")>()),
  todayInIndia: mockToday,
}));

import { admitChild, type AdmitInput } from "./admit";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SCHOOL = id(1);
const CLASS = id(2);
const SECTION = id(3);
const CHILD = id(4);
const OTHER = id(5);
const TODAY = "2026-10-05";

function setup(responses: MockResponses = {}, role = "office") {
  const supabase = createMockSupabase({ user: { id: "user-1" }, responses });
  mockStaffForAction.mockResolvedValue({
    ok: true,
    actor: { supabase, schoolId: SCHOOL, slug: "sunrise", staffId: id(9), role, fullName: "Omkar Office", codes: defaultKind(role)?.codes ?? [] },
  });
  return supabase;
}

const input = (over: Partial<AdmitInput> = {}): AdmitInput => ({
  firstName: " Aarav ",
  lastName: "Sharma",
  dateOfBirth: "2018-04-12",
  admissionNo: " DEV-007 ",
  classLevelId: CLASS,
  sectionId: SECTION,
  rollNo: "12",
  admittedOn: TODAY,
  family: [
    { relation: "father", name: "Rakesh Sharma", phone: "+91 98765 43210", email: "rakesh@example.com" },
    { relation: "mother", name: "Neha Sharma", phone: "", email: "" },
    { relation: "guardian", name: "", phone: "", email: "" },
  ],
  mainContact: "father",
  differentFrom: [],
  signIn: null,
  links: [],
  knownSeen: [],
  gender: "",
  category: "",
  ...over,
});

const admitted = { "rpc.admit_child_with_family": { data: { student_id: CHILD, enrollment_id: id(6), guardian_ids: [id(7), id(8)] } } };
const sentArgs = (supabase: ReturnType<typeof setup>, fn: string) => supabase.callsFor(`rpc.${fn}`)[0]?.args[0] as Record<string, unknown>;

beforeEach(() => {
  vi.clearAllMocks();
  mockToday.mockReturnValue(TODAY);
  mockReadKnownParents.mockResolvedValue([]);
  mockGiveSignIn.mockResolvedValue({ ok: true, kind: "created", email: "rakesh@example.com", emailed: true });
  mockTellClassTeacher.mockResolvedValue("sent");
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("admitChild", () => {
  it("admits the child with the family in one step, in the school from the address", async () => {
    const supabase = setup(admitted);
    expect(await admitChild("sunrise", input())).toEqual({ ok: true, id: CHILD, signIn: null, teacher: "sent" });
    expect(mockStaffForAction).toHaveBeenCalledWith("sunrise");
    expect(sentArgs(supabase, "possible_same_child")).toEqual({
      p_school_id: SCHOOL,
      p_full_name: "Aarav Sharma",
      p_date_of_birth: "2018-04-12",
      p_admission_no: "DEV-007",
    });
    expect(sentArgs(supabase, "admit_child_with_family")).toEqual({
      p_school_id: SCHOOL,
      p_full_name: "Aarav Sharma",
      p_date_of_birth: "2018-04-12",
      p_father_name: "Rakesh Sharma",
      p_mother_name: "Neha Sharma",
      p_admission_no: "DEV-007",
      p_class_level_id: CLASS,
      p_admitted_on: TODAY,
      p_section_id: SECTION,
      p_roll_no: "12",
      p_family: [
        { relation: "father", full_name: "Rakesh Sharma", phone: "9876543210", email: "rakesh@example.com", is_primary_contact: true },
        { relation: "mother", full_name: "Neha Sharma", phone: null, email: null, is_primary_contact: false },
      ],
    });
    expect(mockRevalidatePath).toHaveBeenCalledWith("/[school]", "layout");
    // The Section's Class teacher hears of the child (step 12).
    expect(mockTellClassTeacher).toHaveBeenCalledWith(expect.objectContaining({ schoolId: SCHOOL }), expect.objectContaining({ studentId: CHILD, sectionId: SECTION }));
  });

  it("sends the gender and category the office chose, and refuses one that is on no list", async () => {
    const supabase = setup(admitted);
    expect(await admitChild("sunrise", input({ gender: "girl", category: "st" }))).toMatchObject({ ok: true });
    expect(sentArgs(supabase, "admit_child_with_family")).toMatchObject({ p_gender: "girl", p_social_category: "st" });
    for (const [choice, sent, left] of [
      [{ gender: "boy" }, { p_gender: "boy" }, "p_social_category"],
      [{ category: "obc" }, { p_social_category: "obc" }, "p_gender"],
    ] as const) {
      const one = setup(admitted);
      await admitChild("sunrise", input(choice));
      expect(sentArgs(one, "admit_child_with_family")).toMatchObject(sent);
      expect(sentArgs(one, "admit_child_with_family")).not.toHaveProperty(left);
    }
    const other = setup(admitted);
    expect(await admitChild("sunrise", input({ category: "mbc" }))).toMatchObject({ ok: false });
    expect(other.callsFor("rpc.admit_child_with_family")).toHaveLength(0);
  });

  it("says how the Class teacher's email went, so the page can ask the office to tell them another way (#324)", async () => {
    setup(admitted);
    mockTellClassTeacher.mockResolvedValue("not_sent");
    expect(await admitChild("sunrise", input())).toMatchObject({ ok: true, teacher: "not_sent" });
  });

  it("admits into the Class only when no Section is chosen, and then sends no roll number", async () => {
    const supabase = setup(admitted);
    expect(await admitChild("sunrise", input({ sectionId: null, rollNo: "12" }))).toEqual({ ok: true, id: CHILD, signIn: null, teacher: null });
    const args = sentArgs(supabase, "admit_child_with_family");
    expect(args).not.toHaveProperty("p_section_id");
    expect(args).not.toHaveProperty("p_roll_no");
    // No Section, no Class teacher to tell yet.
    expect(mockTellClassTeacher).not.toHaveBeenCalled();
  });

  it("checks the form before asking who is asking", async () => {
    setup(admitted);
    const refused = async (over: Partial<AdmitInput>) => admitChild("sunrise", input(over));
    expect(await refused({ firstName: "  " })).toMatchObject({ ok: false, field: "firstName" });
    expect(await refused({ firstName: "A".repeat(81) })).toMatchObject({ ok: false, field: "firstName" });
    expect(await refused({ dateOfBirth: "2018-02-30" })).toMatchObject({ ok: false, field: "dateOfBirth" });
    expect(await refused({ dateOfBirth: "2026-10-06" })).toEqual({ ok: false, error: "The date of birth can't be in the future.", field: "dateOfBirth" });
    expect(await refused({ admissionNo: " " })).toMatchObject({ ok: false, field: "admissionNo" });
    expect(await refused({ classLevelId: "" })).toMatchObject({ ok: false, field: "classLevel" });
    expect(await refused({ admittedOn: "soon" })).toMatchObject({ ok: false, field: "admittedOn" });
    expect(
      await refused({ family: [{ relation: "father", name: "", phone: "9876543210", email: "" }], mainContact: null }),
    ).toEqual({ ok: false, error: "Enter the father's name, or leave their phone and email empty.", field: "fatherName" });
    expect(await refused({ family: [{ relation: "mother", name: "Neha", phone: "12345", email: "" }], mainContact: null })).toMatchObject({
      field: "motherPhone",
    });
    expect(await refused({ family: [{ relation: "mother", name: "Neha", phone: "", email: "neha@" }], mainContact: null })).toMatchObject({
      field: "motherEmail",
    });
    expect(await refused({ mainContact: "guardian" })).toMatchObject({ ok: false, field: "mainContact" });
    expect(mockStaffForAction).not.toHaveBeenCalled();
  });

  it("is only for whoever holds 'admit children'", async () => {
    const supabase = setup(admitted, "teacher");
    expect(await admitChild("sunrise", input())).toEqual({ ok: false, error: "Only staff who admit children can do this." });
    expect(supabase.calls).toHaveLength(0);
    mockStaffForAction.mockResolvedValue({ ok: false, refusal: "try_again" });
    expect(await admitChild("sunrise", input())).toEqual({ ok: false, error: "Couldn't reach Rahat just now. Try again in a moment." });
  });

  it("refuses an admission number another child has, by their name", async () => {
    const supabase = setup({
      ...admitted,
      "rpc.possible_same_child": {
        data: [{ student_id: OTHER, full_name: "Diya Test", admission_no: "dev-007", place: "4-A", left_on: null, same_number: true }],
      },
    });
    expect(await admitChild("sunrise", input())).toEqual({
      ok: false,
      error: "That admission number already belongs to Diya Test.",
      field: "admissionNo",
    });
    expect(supabase.callsFor("rpc.admit_child_with_family")).toHaveLength(0);
  });

  it("shows a child with the same name and date of birth, and admits once the office says this one is different", async () => {
    const same = {
      "rpc.possible_same_child": {
        data: [{ student_id: OTHER, full_name: "Aarav Sharma", admission_no: "DEV-002", place: "4-A", left_on: null, same_number: false }],
      },
    };
    const first = setup({ ...admitted, ...same });
    expect(await admitChild("sunrise", input())).toEqual({
      ok: false,
      error: "This child may already be on the register",
      sameChildren: [{ id: OTHER, name: "Aarav Sharma", admissionNo: "DEV-002", place: "4-A", leftOn: null }],
    });
    expect(first.callsFor("rpc.admit_child_with_family")).toHaveLength(0);
    const second = setup({ ...admitted, ...same });
    expect(await admitChild("sunrise", input({ differentFrom: [OTHER] }))).toEqual({ ok: true, id: CHILD, signIn: null, teacher: "sent" });
    expect(second.callsFor("rpc.admit_child_with_family")).toHaveLength(1);
  });

  it("puts the database's refusals into words, with the field at fault", async () => {
    const refusedBy = async (error: { code?: string; hint?: string }) => {
      setup({ "rpc.admit_child_with_family": { error } });
      return admitChild("sunrise", input());
    };
    expect(await refusedBy({ code: "23505", hint: "admission_no_taken" })).toMatchObject({ field: "admissionNo" });
    expect(await refusedBy({ code: "23514", hint: "class_unknown" })).toMatchObject({ field: "classLevel" });
    expect(await refusedBy({ code: "23514", hint: "place_outside_session" })).toMatchObject({ field: "admittedOn" });
    expect(await refusedBy({ code: "23514", hint: "family_invalid" })).toEqual({
      ok: false,
      error: "Check the family's names, phones and emails.",
    });
    expect(await refusedBy({ code: "42501" })).toEqual({ ok: false, error: "Only staff who admit children can do this." });
    expect(await refusedBy({ code: "08006" })).toEqual({ ok: false, error: "Couldn't save. Try again in a moment." });
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });

  it("says 'couldn't reach' when the duplicate check cannot be read", async () => {
    setup({ "rpc.possible_same_child": { error: { message: "connection reset" } } });
    expect(await admitChild("sunrise", input())).toEqual({ ok: false, error: "Couldn't reach Rahat just now. Try again in a moment." });
  });

  it("gives the parent the office picked the sign-in after admitting, with the admission's names", async () => {
    const supabase = setup({
      "rpc.admit_child_with_family": {
        data: { student_id: CHILD, family: [{ relation: "father", guardian_id: id(7) }, { relation: "mother", guardian_id: id(8) }] },
      },
      "class_levels.select": { data: { name: "Class III" } },
      "sections.select": { data: { session_id: id(20) } },
      "schools.select": { data: { name: "Sunrise School", current_session_id: id(21) } },
      "academic_sessions.select": { data: { name: "2026-27" } },
    });
    const result = await admitChild("sunrise", input({ signIn: "father" }));
    expect(result).toEqual({ ok: true, id: CHILD, signIn: { ok: true, kind: "created", email: "rakesh@example.com", emailed: true }, teacher: "sent" });
    expect(mockGiveSignIn).toHaveBeenCalledWith(expect.objectContaining({ schoolId: SCHOOL }), {
      guardianId: id(7),
      email: "rakesh@example.com",
      parentName: "Rakesh Sharma",
      childName: "Aarav Sharma",
      school: "Sunrise School",
      className: "Class III",
      sessionName: "2026-27",
      payload: { student_id: CHILD },
    });
    // The session is the chosen Section's.
    expect(supabase.callsFor("academic_sessions")).toContainEqual(expect.objectContaining({ method: "eq", args: ["id", id(20)] }));
  });

  it("refuses a sign-in for a parent with no email, beside their email, before anything else", async () => {
    const supabase = setup(admitted);
    expect(await admitChild("sunrise", input({ signIn: "mother" }))).toEqual({
      ok: false,
      error: "Enter the mother's email to give them the Rahat sign-in, or choose no sign-in for now.",
      field: "motherEmail",
    });
    expect(supabase.calls).toHaveLength(0);
  });

  it("keeps the child admitted when the sign-in can't be given, and says so", async () => {
    mockGiveSignIn.mockRejectedValue(new Error("boom"));
    setup({ "rpc.admit_child_with_family": { data: { student_id: CHILD, family: [{ relation: "father", guardian_id: id(7) }] } } });
    expect(await admitChild("sunrise", input({ signIn: "father" }))).toEqual({
      ok: true,
      id: CHILD,
      signIn: { ok: false, error: "Couldn't give the sign-in. Give it from the child's record." },
      teacher: "sent",
    });
    mockGiveSignIn.mockResolvedValue({ ok: false, error: "That email is a school admin's sign-in." });
    setup({ "rpc.admit_child_with_family": { data: { student_id: CHILD, family: [{ relation: "father", guardian_id: id(7) }] } } });
    expect(await admitChild("sunrise", input({ signIn: "father" }))).toMatchObject({ ok: true, signIn: { ok: false } });
    expect(mockRevalidatePath).toHaveBeenCalled();
  });

  it("shows the parents the school already has once, then links the ones the office keeps ticked", async () => {
    const neha = {
      personId: "mother",
      guardianId: id(30),
      name: "Neha Sharma",
      by: "phone",
      children: [{ name: "Diya Sharma", relation: "mother", place: "4-A" }],
      signsIn: true,
    };
    mockReadKnownParents.mockResolvedValue([neha]);
    const family = [
      { relation: "father" as const, name: "Rakesh Sharma", phone: "", email: "rakesh@example.com" },
      { relation: "mother" as const, name: "Neha Sharma", phone: "9876500000", email: "" },
    ];
    const first = setup(admitted);
    expect(await admitChild("sunrise", input({ family }))).toEqual({
      ok: false,
      error: "Some of this family is already on the school's records. Check them above, then admit again.",
      knownParents: [neha],
    });
    expect(first.callsFor("rpc.admit_child_with_family")).toHaveLength(0);
    expect(mockReadKnownParents).toHaveBeenCalledWith(expect.anything(), SCHOOL, [
      { id: "father", phone: null, email: "rakesh@example.com" },
      { id: "mother", phone: "9876500000", email: null },
    ]);

    const second = setup(admitted);
    const linked = input({ family, knownSeen: [id(30)], links: [{ relation: "mother", guardianId: id(30) }] });
    expect(await admitChild("sunrise", linked)).toMatchObject({ ok: true });
    expect((sentArgs(second, "admit_child_with_family").p_family as object[])[1]).toEqual({
      relation: "mother",
      full_name: "Neha Sharma",
      phone: "9876500000",
      email: null,
      is_primary_contact: false,
      guardian_id: id(30),
    });

    // Unticked: the parent is recorded again, as the office chose.
    const third = setup(admitted);
    expect(await admitChild("sunrise", input({ family, knownSeen: [id(30)] }))).toMatchObject({ ok: true });
    expect((sentArgs(third, "admit_child_with_family").p_family as object[])[1]).not.toHaveProperty("guardian_id");
  });

  it("asks again when a link no longer matches the parents found, and says 'couldn't reach' when they can't be looked up", async () => {
    mockReadKnownParents.mockResolvedValue([]);
    setup(admitted);
    expect(await admitChild("sunrise", input({ knownSeen: [id(30)], links: [{ relation: "mother", guardianId: id(30) }] }))).toMatchObject({
      ok: false,
      knownParents: [],
    });
    mockReadKnownParents.mockRejectedValue(new Error("read failed"));
    setup(admitted);
    expect(await admitChild("sunrise", input())).toEqual({ ok: false, error: "Couldn't reach Rahat just now. Try again in a moment." });
  });
});
