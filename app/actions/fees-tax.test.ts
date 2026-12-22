import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Accounts' side of the yearly fee certificate for income tax (docs/fees.md,
 * part 9), with Supabase and the printing stood in for: making a child's
 * certificate (marking which fee heads count is fees-plan.test.ts). What the
 * database decides (who may make one, what counts, one certificate until
 * something changes) is proven on a real database in supabase/rls.integration.test.ts
 * ("fees part 9"). The check numbers are the plan's.
 */

const SCHOOL = "school-1";
const KABIR = "33333333-3333-4333-8333-333333333333";

const { mockStaffForAction, mockMake } = vi.hoisted(() => ({ mockStaffForAction: vi.fn(), mockMake: vi.fn() }));
vi.mock("@/lib/school/staff-actor", () => ({ staffForAction: mockStaffForAction }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/fees/tax-certificate", () => ({ makeTaxCertificate: mockMake }));
vi.mock("@/lib/fees/print-deps", () => ({ feePrintDeps: vi.fn() }));

import { makeChildTaxCertificate } from "./fees-tax";

function form(fields: [string, string][]): FormData {
  const f = new FormData();
  for (const [k, v] of fields) f.append(k, v);
  return f;
}

/** Mr Arun signed in. */
function arun() {
  const supabase = { from: vi.fn() };
  mockStaffForAction.mockResolvedValue({ ok: true, actor: { supabase, schoolId: SCHOOL, userId: "user-arun", staffId: "staff-arun", role: "teacher" } });
  return { supabase };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  mockMake.mockResolvedValue({ ok: true, id: "cert-1", number: "DEV/FT/2026-27/0001", print: "printed" });
});

describe("Mr Arun makes Kabir's certificate for a parent at the window", () => {
  it("check 8: he makes Kabir's for the year he pressed, as himself, and the page says its number", async () => {
    const { supabase } = arun();
    const to = await makeChildTaxCertificate("dev-school", form([["student", KABIR], ["year", "2025"]]));
    expect(mockMake).toHaveBeenCalledWith(supabase, expect.any(Function), { schoolId: SCHOOL, userId: "user-arun", studentId: KABIR, year: 2025 });
    expect(to).toMatch(new RegExp(`^/dev-school/fees/children/${KABIR}\\?tax_made=DEV%2FFT%2F2026-27%2F0001&n=`));
    expect(to).not.toContain("shown=no");
  });

  it("one the family couldn't be shown is said so, with its number", async () => {
    arun();
    mockMake.mockResolvedValue({ ok: true, id: "cert-1", number: "DEV/FT/2026-27/0001", print: "not_shown" });
    expect(await makeChildTaxCertificate("dev-school", form([["student", KABIR], ["year", "2025"]]))).toMatch(/\?tax_made=DEV%2FFT%2F2026-27%2F0001&shown=no&n=/);
  });

  it("one that couldn't be printed is never said to be ready", async () => {
    arun();
    mockMake.mockResolvedValue({ ok: true, id: "cert-1", number: "DEV/FT/2026-27/0001", print: "failed" });
    const to = await makeChildTaxCertificate("dev-school", form([["student", KABIR], ["year", "2025"]]));
    expect(to).toContain("tax_error=failed");
    expect(to).not.toContain("tax_made");
  });

  it("check 4: while a fee Kabir's family paid is unmarked, the page says to mark it first", async () => {
    arun();
    mockMake.mockResolvedValue({ ok: false, error: "heads" });
    expect(await makeChildTaxCertificate("dev-school", form([["student", KABIR], ["year", "2025"]]))).toContain("tax_error=heads");
  });

  it("a year or a child that isn't one never reaches the database", async () => {
    arun();
    expect(await makeChildTaxCertificate("dev-school", form([["student", KABIR], ["year", "20x5"]]))).toContain("tax_error=try_again");
    expect(await makeChildTaxCertificate("dev-school", form([["student", "kabir"], ["year", "2025"]]))).toMatch(/^\/dev-school\/fees\?/);
    expect(mockMake).not.toHaveBeenCalled();
  });

  it("signed out, he is asked to sign in, and nothing is made", async () => {
    mockStaffForAction.mockResolvedValue({ ok: false, refusal: "sign_in" });
    expect(await makeChildTaxCertificate("dev-school", form([["student", KABIR], ["year", "2025"]]))).toContain("tax_error=sign_in");
    expect(mockMake).not.toHaveBeenCalled();
  });
});
