import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

/**
 * Accounts' side of a family paying directly (docs/fees.md, part 7), with
 * Supabase, "who is asking" and the receipt printing mocked. The database's
 * own rules (who may, what a claim pays, one UTR one payment) are proven in
 * the tenant-isolation suite; here: what is asked of the database, that a
 * receipt prints only on Confirm, and where each answer sends the page.
 */

const { mockStaffForAction, mockRedirect, mockPrint } = vi.hoisted(() => ({
  mockStaffForAction: vi.fn(),
  // No save here leaves by redirect(): each answers the page to open, or the form's state.
  mockRedirect: vi.fn((to: string) => {
    throw new Error(`REDIRECT ${to}`);
  }),
  mockPrint: vi.fn(),
}));
vi.mock("@/lib/school/staff-actor", () => ({ staffForAction: mockStaffForAction }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: mockRedirect }));
vi.mock("@/lib/fees/receipts", () => ({ printFeeIssue: mockPrint }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({}) }));
vi.mock("@/lib/documents/issuing", () => ({ fileServerPdf: vi.fn(), printIssue: vi.fn() }));
vi.mock("@/lib/documents/look-read", () => ({ readDocumentLook: vi.fn() }));

import { confirmFeeClaim, markFeeClaimNotReceived } from "./fees-claims";
import { saveFeePayWays } from "./fees-ways";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SCHOOL = id(1);
const CLAIM = id(2);
const KABIR = id(3);

const HERE: MockResponses = { "fee_pay_claims.select": { data: { id: CLAIM, student_id: KABIR } } };

function setup(responses: MockResponses = {}) {
  const supabase = createMockSupabase({ user: { id: "arun" }, responses: { ...HERE, ...responses } });
  mockStaffForAction.mockResolvedValue({ ok: true, actor: { supabase, schoolId: SCHOOL, userId: "arun", slug: "nextgen" } });
  return supabase;
}

const form = (fields: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  return f;
};

/**
 * The page a save opens next, without its `n`: a mark new on every save, so
 * the page opens again even when nothing else in its address changed (#252).
 */
async function landing(run: Promise<string>): Promise<string> {
  const to = new URL(await run, "https://rahat.test");
  expect(to.searchParams.get("n")).toMatch(/^[0-9a-z]+$/);
  to.searchParams.delete("n");
  return `${to.pathname}${to.search}`;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  mockPrint.mockResolvedValue("printed");
});

describe("Payments to confirm", () => {
  it("check 6: Mr Arun confirms Sunita's ₹7,000; the payment is recorded on the family's day and its receipt printed", async () => {
    const supabase = setup({ "rpc.fees_confirm_claim": { data: [{ payment_id: id(4), receipt_id: id(5), number: "NG/FR/2026-27/0007", issued_on: "2026-12-22" }] } });
    const to = await landing(confirmFeeClaim("nextgen", form({ claim: CLAIM, received_on: "" })));
    expect(to).toBe("/nextgen/fees/to-confirm?confirmed=NG%2FFR%2F2026-27%2F0007");
    const args = supabase.callsFor("rpc.fees_confirm_claim")[0]!.args[0] as Record<string, unknown>;
    expect(args).toMatchObject({ p_claim: CLAIM, p_received_on: null });
    expect(typeof args.p_code_hash).toBe("string");
    expect(mockPrint).toHaveBeenCalledTimes(1);
    expect(mockPrint.mock.calls[0]![1]).toEqual({ schoolId: SCHOOL, userId: "arun", studentId: KABIR });
  });

  it("confirms on the day the money reached the bank when Accounts gives one", async () => {
    const supabase = setup({ "rpc.fees_confirm_claim": { data: [{ payment_id: id(4), receipt_id: id(5), number: "R1", issued_on: "2026-12-23" }] } });
    await landing(confirmFeeClaim("nextgen", form({ claim: CLAIM, received_on: "2026-12-23" })));
    expect(supabase.callsFor("rpc.fees_confirm_claim")[0]!.args[0]).toMatchObject({ p_received_on: "2026-12-23" });
  });

  it("says the payment is confirmed but its receipt did not print, when printing fails", async () => {
    setup({ "rpc.fees_confirm_claim": { data: [{ payment_id: id(4), receipt_id: id(5), number: "NG/FR/2026-27/0007", issued_on: "2026-12-22" }] } });
    mockPrint.mockResolvedValue("failed");
    expect(await landing(confirmFeeClaim("nextgen", form({ claim: CLAIM, received_on: "" })))).toBe("/nextgen/fees/to-confirm?error=not_printed");
  });

  it("says the receipt is printed but not yet in the family's documents, when it was filed but not shown", async () => {
    setup({ "rpc.fees_confirm_claim": { data: [{ payment_id: id(4), receipt_id: id(5), number: "R7", issued_on: "2026-12-22" }] } });
    mockPrint.mockResolvedValue("not_shown");
    expect(await landing(confirmFeeClaim("nextgen", form({ claim: CLAIM, received_on: "" })))).toBe("/nextgen/fees/to-confirm?confirmed=R7&shown=no");
  });

  it("check 7: Not received tells the family with the note, and no receipt is printed", async () => {
    const supabase = setup({ "rpc.fees_claim_not_received": { data: null } });
    const to = await landing(markFeeClaimNotReceived("nextgen", form({ claim: CLAIM, note: "Not in our statement by 28 December" })));
    expect(to).toBe("/nextgen/fees/to-confirm?told=1");
    expect(supabase.callsFor("rpc.fees_claim_not_received")[0]!.args[0]).toEqual({ p_claim: CLAIM, p_note: "Not in our statement by 28 December" });
    expect(mockPrint).not.toHaveBeenCalled();
  });

  it("says in words when the claim was already settled, or its months were paid another way meanwhile", async () => {
    setup({ "rpc.fees_confirm_claim": { error: { message: "x", hint: "fees_claim_standing" } } });
    expect(await landing(confirmFeeClaim("nextgen", form({ claim: CLAIM })))).toBe("/nextgen/fees/to-confirm?error=standing");
    setup({ "rpc.fees_confirm_claim": { error: { message: "x", hint: "fees_pay_too_much" } } });
    expect(await landing(confirmFeeClaim("nextgen", form({ claim: CLAIM })))).toBe("/nextgen/fees/to-confirm?error=too_much");
    expect(mockPrint).not.toHaveBeenCalled();
  });

  it("refuses a note over 300 letters before asking the database to change anything", async () => {
    const supabase = setup();
    expect(await landing(markFeeClaimNotReceived("nextgen", form({ claim: CLAIM, note: "x".repeat(301) })))).toBe("/nextgen/fees/to-confirm?error=note");
    expect(supabase.callsFor("rpc.fees_claim_not_received")).toHaveLength(0);
  });

  it("settles only a claim of the school in the address, though the person keeps fees at another school too", async () => {
    const supabase = setup({ "fee_pay_claims.select": { data: null } });
    expect(await landing(confirmFeeClaim("nextgen", form({ claim: CLAIM })))).toBe("/nextgen/fees/to-confirm?error=not_yours");
    expect(await landing(markFeeClaimNotReceived("nextgen", form({ claim: CLAIM, note: "" })))).toBe("/nextgen/fees/to-confirm?error=not_yours");
    expect(supabase.callsFor("fee_pay_claims")).toContainEqual(expect.objectContaining({ method: "eq", args: ["school_id", SCHOOL] }));
    expect(supabase.callsFor("rpc.fees_confirm_claim")).toHaveLength(0);
    expect(supabase.callsFor("rpc.fees_claim_not_received")).toHaveLength(0);
    expect(mockPrint).not.toHaveBeenCalled();
  });
});

describe("Online payments", () => {
  it("sends a pasted account number to the database whole, spaces and all, for it to drop the spaces", async () => {
    const supabase = setup({ "rpc.fees_set_pay_ways": { data: null } });
    await saveFeePayWays(
      "nextgen",
      { error: null, saved: false },
      form({ bank_on: "on", bank_holder: "NextGen Public School", bank_account: "5010 0123 4567 8901", bank_ifsc: "HDFC0001234", bank_name: "" }),
    );
    expect(supabase.callsFor("rpc.fees_set_pay_ways")[0]!.args[0]).toMatchObject({ p_bank_on: true, p_bank_account: "5010 0123 4567 8901" });
  });

  it("check 8: saves UPI on with the QR's fields and bank transfer off", async () => {
    const supabase = setup({ "rpc.fees_set_pay_ways": { data: null } });
    const answer = await saveFeePayWays(
      "nextgen",
      { error: null, saved: false },
      form({ upi_on: "on", upi_id: " nextgen.school@okaxis ", upi_name: "NextGen Public School", upi_merchant_code: "8220", bank_holder: "", bank_account: "", bank_ifsc: "", bank_name: "" }),
    );
    expect(answer).toEqual({ error: null, saved: true });
    expect(supabase.callsFor("rpc.fees_set_pay_ways")[0]!.args[0]).toEqual({
      p_school: SCHOOL,
      p_upi_on: true,
      p_upi_id: "nextgen.school@okaxis",
      p_upi_name: "NextGen Public School",
      p_upi_merchant_code: "8220",
      p_bank_on: false,
      p_bank_holder: "",
      p_bank_account: "",
      p_bank_ifsc: "",
      p_bank_name: "",
    });
  });

  it("names the field the database refused, and answers the form so what was typed stays", async () => {
    setup({ "rpc.fees_set_pay_ways": { error: { message: "x", hint: "fees_bank_ifsc" } } });
    expect(await saveFeePayWays("nextgen", { error: null, saved: false }, form({ bank_on: "on" }))).toEqual({
      error: "Type the IFSC: 11 letters and digits, such as HDFC0001234.",
      saved: false,
    });
    expect(mockRedirect).not.toHaveBeenCalled();
  });

  it("asks someone who isn't signed in to sign in again", async () => {
    mockStaffForAction.mockResolvedValue({ ok: false, refusal: "sign_in" });
    expect((await saveFeePayWays("nextgen", { error: null, saved: false }, form({}))).error).toBe("Sign in again to change the ways to pay.");
  });
});
