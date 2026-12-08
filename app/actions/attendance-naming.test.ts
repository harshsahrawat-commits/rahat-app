import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

/**
 * Naming a teacher for a day, with Supabase and "who is asking" mocked. Who
 * may name, which days and whom are the database's (name_register_teacher(),
 * migration 20261208100000, proven in the tenant-isolation suite); here: the
 * checks that come first, that the database is asked once with what was
 * chosen, never who is naming, and its refusals in words.
 */

const { mockStaffForAction, mockRevalidatePath, mockToday } = vi.hoisted(() => ({
  mockStaffForAction: vi.fn(),
  mockRevalidatePath: vi.fn(),
  mockToday: vi.fn(),
}));
vi.mock("@/lib/school/staff-actor", () => ({ staffForAction: mockStaffForAction }));
vi.mock("next/cache", () => ({ revalidatePath: mockRevalidatePath }));
vi.mock("@/lib/attendance/register", async (actual) => ({
  ...(await actual<typeof import("@/lib/attendance/register")>()),
  todayInIndia: mockToday,
}));

import { nameRegisterTeacher } from "./attendance-naming";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SCHOOL = id(1);
const SECTION = id(2);
const DEV = id(3);
const IYER = id(4);
const SHARMA = id(5);
const RAO = id(6);
const TODAY = "2026-12-10";

function setup(who: { staffId: string; role: string; fullName: string }, responses: MockResponses = {}) {
  const supabase = createMockSupabase({ user: { id: "user-1" }, responses: { "rpc.name_register_teacher": { data: null }, ...responses } });
  mockStaffForAction.mockResolvedValue({ ok: true, actor: { supabase, schoolId: SCHOOL, slug: "sunrise", ...who, codes: [] } });
  return supabase;
}
const rpcCalls = (s: ReturnType<typeof setup>) => s.callsFor("rpc.name_register_teacher");

beforeEach(() => {
  vi.clearAllMocks();
  mockToday.mockReturnValue(TODAY);
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("naming a teacher for a day", () => {
  it("lets Mrs Sharma name Mr Dev for Monday 14 December on 3-A's attendance page", async () => {
    const s = setup({ staffId: SHARMA, role: "teacher", fullName: "Mrs Sharma" });
    expect(await nameRegisterTeacher("sunrise", { sectionId: SECTION, day: "2026-12-14", staffId: DEV })).toEqual({ ok: true });
    expect(rpcCalls(s)).toHaveLength(1);
    expect(rpcCalls(s)[0]!.args[0]).toEqual({ p_section: SECTION, p_day: "2026-12-14", p_staff: DEV });
    expect(mockRevalidatePath).toHaveBeenCalledWith("/[school]", "layout");
  });

  it("lets Mrs Rao, the admin, name Ms Iyer for a day when Mrs Sharma named nobody", async () => {
    const s = setup({ staffId: RAO, role: "admin", fullName: "Mrs Rao" });
    expect(await nameRegisterTeacher("sunrise", { sectionId: SECTION, day: "2026-12-11", staffId: IYER })).toEqual({ ok: true });
    expect(rpcCalls(s)[0]!.args[0]).toEqual({ p_section: SECTION, p_day: "2026-12-11", p_staff: IYER });
  });

  it("takes a name away by sending no teacher", async () => {
    const s = setup({ staffId: SHARMA, role: "teacher", fullName: "Mrs Sharma" });
    expect(await nameRegisterTeacher("sunrise", { sectionId: SECTION, day: "2026-12-14", staffId: null })).toEqual({ ok: true });
    expect(rpcCalls(s)[0]!.args[0]).toEqual({ p_section: SECTION, p_day: "2026-12-14", p_staff: null });
  });

  it("tells Mrs Rao the Class teacher already named a teacher, in words", async () => {
    setup({ staffId: RAO, role: "admin", fullName: "Mrs Rao" }, { "rpc.name_register_teacher": { error: { code: "23514", message: "x", hint: "register_name_taken" } } });
    const r = await nameRegisterTeacher("sunrise", { sectionId: SECTION, day: "2026-12-14", staffId: IYER });
    expect(r).toEqual({ ok: false, error: expect.stringMatching(/Class teacher already named/) });
  });

  it("says it couldn't save, and logs, for a refusal it has no words for", async () => {
    setup({ staffId: SHARMA, role: "teacher", fullName: "Mrs Sharma" }, { "rpc.name_register_teacher": { error: { code: "XX000", message: "boom", hint: null } } });
    expect(await nameRegisterTeacher("sunrise", { sectionId: SECTION, day: "2026-12-14", staffId: DEV })).toEqual({ ok: false, error: "Couldn't save. Try again." });
    expect(console.error).toHaveBeenCalled();
  });

  it("asks nothing of the database for a day outside today and the next fourteen, or a choice that is not an id", async () => {
    const s = setup({ staffId: SHARMA, role: "teacher", fullName: "Mrs Sharma" });
    for (const day of ["2026-12-09", "2026-12-25", "14 December", ""]) {
      expect((await nameRegisterTeacher("sunrise", { sectionId: SECTION, day, staffId: DEV })).ok, day).toBe(false);
    }
    expect((await nameRegisterTeacher("sunrise", { sectionId: "nope", day: "2026-12-14", staffId: DEV })).ok).toBe(false);
    expect((await nameRegisterTeacher("sunrise", { sectionId: SECTION, day: "2026-12-14", staffId: "nope" })).ok).toBe(false);
    expect(rpcCalls(s)).toHaveLength(0);
  });

  it("answers sign in again when nobody is signed in", async () => {
    mockStaffForAction.mockResolvedValue({ ok: false, refusal: "sign_in" });
    expect(await nameRegisterTeacher("sunrise", { sectionId: SECTION, day: "2026-12-14", staffId: DEV })).toEqual({ ok: false, error: "Sign in again." });
  });
});
