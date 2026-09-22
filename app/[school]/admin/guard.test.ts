import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The admin area's gate, run for real with its two lookups mocked. notFound()
 * throws in Next, so the mock throws too: a gate that forgot to stop would
 * fall through and fail loudly.
 */

const { mockNotFound, mockSchoolBySlug, mockStaffRoleIn } = vi.hoisted(() => ({
  mockNotFound: vi.fn(() => {
    throw { __notFound: true };
  }),
  mockSchoolBySlug: vi.fn(),
  mockStaffRoleIn: vi.fn(),
}));

vi.mock("next/navigation", () => ({ notFound: mockNotFound }));
vi.mock("@/lib/supabase/access", () => ({
  schoolBySlug: mockSchoolBySlug,
  staffRoleIn: mockStaffRoleIn,
}));

import { isAdminOf, requireAdminSchool } from "./guard";

const SUNRISE = { id: "school-1", slug: "sunrise" };

async function outcome(slug: string): Promise<"not found" | { id: string; slug: string }> {
  try {
    return await requireAdminSchool(slug);
  } catch (e) {
    if (typeof e === "object" && e !== null && "__notFound" in e) return "not found";
    throw e;
  }
}

beforeEach(() => {
  mockNotFound.mockClear();
  mockSchoolBySlug.mockReset();
  mockStaffRoleIn.mockReset();
});

describe("requireAdminSchool", () => {
  it("lets the school's admin in and returns the school", async () => {
    mockSchoolBySlug.mockResolvedValue(SUNRISE);
    mockStaffRoleIn.mockResolvedValue("admin");
    expect(await outcome("sunrise")).toEqual(SUNRISE);
    expect(mockStaffRoleIn).toHaveBeenCalledWith("school-1");
  });

  it("shows every other account kind the not-found view", async () => {
    mockSchoolBySlug.mockResolvedValue(SUNRISE);
    for (const role of ["principal", "teacher", "office", "counselor", null]) {
      mockStaffRoleIn.mockResolvedValue(role);
      expect(await outcome("sunrise"), String(role)).toBe("not found");
    }
  });

  it("shows a school the person does not belong to the not-found view, without asking for a role", async () => {
    mockSchoolBySlug.mockResolvedValue(null);
    expect(await outcome("moonrise")).toBe("not found");
    expect(mockStaffRoleIn).not.toHaveBeenCalled();
  });

  it("lets a failed role read through to the error screen, never as 'not found'", async () => {
    mockSchoolBySlug.mockResolvedValue(SUNRISE);
    mockStaffRoleIn.mockRejectedValue(new Error("Supabase read failed: timeout"));
    await expect(outcome("sunrise")).rejects.toThrow(/read failed/);
    expect(mockNotFound).not.toHaveBeenCalled();
  });
});

describe("isAdminOf (tab titles)", () => {
  it("is true only for the school's admin", async () => {
    mockSchoolBySlug.mockResolvedValue(SUNRISE);
    mockStaffRoleIn.mockResolvedValue("admin");
    expect(await isAdminOf("sunrise")).toBe(true);
    mockStaffRoleIn.mockResolvedValue("principal");
    expect(await isAdminOf("sunrise")).toBe(false);
    mockSchoolBySlug.mockResolvedValue(null);
    expect(await isAdminOf("moonrise")).toBe(false);
  });
});
