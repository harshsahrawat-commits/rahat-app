import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The fee payment actions on a child's fees page (docs/fees.md, part 4)
 * with Supabase and the printing stood in for. What the database decides
 * (who may record, never more than owed, a returned cash payment refused, a
 * day before the payment was received refused) is proven on a real database
 * in supabase/rls.integration.test.ts ("fees part 3"). Here: each action
 * passes the database what Mr Arun (Accounts; keeps fees) typed, not a day
 * or a standing of its own, and Show family shows only a printed receipt of
 * this child to whoever keeps fees.
 */

const TODAY = "2026-12-22";
const SCHOOL = "school-1";
const KABIR = "33333333-3333-4333-8333-333333333333";
const PAYMENT = "44444444-4444-4444-8444-444444444444";
const ISSUE = "55555555-5555-4555-8555-555555555555";
const TUITION = "11111111-1111-4111-8111-111111111111";

const { mockStaffForAction, mockPrint, mockKeeps, mockAdminRpc } = vi.hoisted(() => ({
  mockStaffForAction: vi.fn(),
  mockPrint: vi.fn(),
  mockKeeps: vi.fn(),
  mockAdminRpc: vi.fn(),
}));
vi.mock("@/lib/school/staff-actor", () => ({ staffForAction: mockStaffForAction }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/attendance/register", () => ({ todayInIndia: () => TODAY }));
vi.mock("@/lib/fees/receipts", () => ({ printFeeIssue: mockPrint }));
vi.mock("@/lib/fees/reads", () => ({ readCurrentSession: async () => ({ id: "session-1", name: "2026-27" }), keepsFeesAt: mockKeeps }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({ rpc: mockAdminRpc }) }));
vi.mock("@/lib/documents/issuing", () => ({ fileServerPdf: vi.fn(), printIssue: vi.fn() }));
vi.mock("@/lib/documents/look-read", () => ({ readDocumentLook: vi.fn() }));

import { cancelFeePayment, printFeeReceiptAgain, recordFeePayment, showFeeIssueToFamily } from "./fees-payment";
import { amountBox, lineKey } from "@/lib/fees/payment-form";

function form(fields: [string, string][]): FormData {
  const f = new FormData();
  for (const [k, v] of fields) f.append(k, v);
  return f;
}

/** Mr Arun signed in; rpc answers each database function by name, and the issue read answers `issue`. */
function arun(answers: Record<string, { data: unknown; error: unknown }>, issue: { data: unknown; error: unknown } = { data: null, error: null }) {
  const rpc = vi.fn(async (fn: string) => answers[fn] ?? { data: null, error: { code: "XX000", message: "not stood in" } });
  const read = { select: vi.fn(), eq: vi.fn(), maybeSingle: vi.fn(async () => issue) };
  read.select.mockReturnValue(read);
  read.eq.mockReturnValue(read);
  const from = vi.fn(() => read);
  mockStaffForAction.mockResolvedValue({ ok: true, actor: { supabase: { rpc, from }, schoolId: SCHOOL, userId: "user-arun", staffId: "staff-arun", role: "teacher" } });
  return { rpc, from, read };
}

const numbered = (id: string, number: string) => ({ data: [{ id, receipt_id: id, number, issued_on: TODAY }], error: null });

beforeEach(() => {
  vi.clearAllMocks();
  mockPrint.mockResolvedValue("printed");
  mockKeeps.mockResolvedValue(true);
  mockAdminRpc.mockResolvedValue({ data: null, error: null });
});

describe("Mr Arun records Sunita's cheque for Kabir", () => {
  it("the receipt's day is the day he typed, 18 December, not today, with the way, reference, payer and lines he ticked", async () => {
    const { rpc } = arun({ fees_record_payment: numbered("receipt-1", "DEV/FR/2026-27/0001") });
    const month = "2026-10-01";
    const to = await recordFeePayment(
      "dev-school",
      form([
        ["student", KABIR],
        ["line", lineKey(month, TUITION)],
        [amountBox(month, TUITION), "5000"],
        ["way", "cheque"],
        ["reference", "004512"],
        ["payer", "Sunita Mehta"],
        ["received_on", "2026-12-18"],
      ]),
    );
    expect(rpc).toHaveBeenCalledWith(
      "fees_record_payment",
      expect.objectContaining({
        p_school: SCHOOL,
        p_student: KABIR,
        p_session: "session-1",
        p_received_on: "2026-12-18",
        p_way: "cheque",
        p_reference: "004512",
        p_payer: "Sunita Mehta",
        p_lines: [{ head_id: TUITION, month, amount: "5000" }],
      }),
    );
    expect(mockPrint).toHaveBeenCalledWith(expect.anything(), { schoolId: SCHOOL, userId: "user-arun", studentId: KABIR }, expect.objectContaining({ id: "receipt-1", number: "DEV/FR/2026-27/0001" }));
    expect(to).toMatch(new RegExp(`^/dev-school/fees/children/${KABIR}\\?recorded=DEV%2FFR%2F2026-27%2F0001&n=`));
  });
});

describe("Mr Arun marks a payment returned or cancelled", () => {
  it("Returned reaches the database as returned, on the day he chose, 20 December, not today", async () => {
    const { rpc } = arun({ fees_cancel_payment: numbered("cancel-1", "DEV/FC/2026-27/0001") });
    await cancelFeePayment("dev-school", form([["student", KABIR], ["payment", PAYMENT], ["status", "returned"], ["on", "2026-12-20"]]));
    expect(rpc).toHaveBeenCalledWith("fees_cancel_payment", expect.objectContaining({ p_payment: PAYMENT, p_status: "returned", p_on: "2026-12-20" }));
  });

  it("Cancel reaches the database as cancelled, with his reason and the day he chose", async () => {
    const { rpc } = arun({ fees_cancel_payment: numbered("cancel-1", "DEV/FC/2026-27/0001") });
    await cancelFeePayment("dev-school", form([["student", KABIR], ["payment", PAYMENT], ["status", "cancelled"], ["on", "2026-12-19"], ["note", "Typed for the wrong child"]]));
    expect(rpc).toHaveBeenCalledWith(
      "fees_cancel_payment",
      expect.objectContaining({ p_payment: PAYMENT, p_status: "cancelled", p_on: "2026-12-19", p_note: "Typed for the wrong child" }),
    );
  });
});

describe("Mr Arun prints a receipt again", () => {
  it("Print again asks the database for that payment's receipt, and prints what it numbers", async () => {
    const { rpc } = arun({ fees_print_again: numbered("receipt-2", "DEV/FR/2026-27/0002") });
    const to = await printFeeReceiptAgain("dev-school", form([["student", KABIR], ["payment", PAYMENT]]));
    expect(rpc).toHaveBeenCalledWith("fees_print_again", expect.objectContaining({ p_payment: PAYMENT }));
    expect(mockPrint).toHaveBeenCalledWith(expect.anything(), expect.anything(), expect.objectContaining({ id: "receipt-2" }));
    expect(to).toContain("printed=DEV%2FFR%2F2026-27%2F0002");
  });
});

describe("Show family, when showing a printed receipt to the family failed", () => {
  const printed = { data: { id: ISSUE, number: "DEV/FR/2026-27/0007", kind: "fee_receipt", student_id: KABIR, pdf_file_id: "file-1" }, error: null };

  it("Mr Arun's Show family shows Kabir's printed receipt to his family, and the page says it is in their Documents", async () => {
    const { from, read } = arun({}, printed);
    const to = await showFeeIssueToFamily("dev-school", form([["student", KABIR], ["issue", ISSUE]]));
    expect(from).toHaveBeenCalledWith("issued_documents");
    expect(read.eq).toHaveBeenCalledWith("school_id", SCHOOL);
    expect(mockAdminRpc).toHaveBeenCalledWith("fees_issue_shown", { p_issue: ISSUE });
    expect(to).toContain("shown_now=DEV%2FFR%2F2026-27%2F0007");
  });

  it("someone who does not keep fees at the school is refused, and nothing is shown", async () => {
    arun({}, printed);
    mockKeeps.mockResolvedValue(false);
    const to = await showFeeIssueToFamily("dev-school", form([["student", KABIR], ["issue", ISSUE]]));
    expect(mockAdminRpc).not.toHaveBeenCalled();
    expect(to).toContain("pay_error=not_yours");
  });

  it("an issue of another child, a document that is not a fee receipt, or one not printed is never shown", async () => {
    for (const data of [
      { ...printed.data, student_id: "66666666-6666-4666-8666-666666666666" },
      { ...printed.data, kind: "bonafide" },
      { ...printed.data, pdf_file_id: null },
      null,
    ]) {
      arun({}, { data, error: null });
      await showFeeIssueToFamily("dev-school", form([["student", KABIR], ["issue", ISSUE]]));
    }
    expect(mockAdminRpc).not.toHaveBeenCalled();
  });

  it("when showing fails again, the page says so in words, so he can try again", async () => {
    arun({}, printed);
    mockAdminRpc.mockResolvedValue({ data: null, error: { code: "XX000", message: "down" } });
    const to = await showFeeIssueToFamily("dev-school", form([["student", KABIR], ["issue", ISSUE]]));
    expect(to).toContain("pay_error=not_shown");
  });
});
