// The fee receipt and its cancellation as they print (docs/fees.md, parts 3
// and 4), from what fees_receipt_data() returns, checked word by word.

import { describe, expect, it } from "vitest";
import { amountInWords, cancellationPage, feeIssueTitle, paidBy, receiptPage, wayNeedsReference, type ReceiptData } from "./receipt-page";

/** Every piece of text on a page, in order, one string. */
function words(node: unknown): string {
  const n = node as { text?: string; content?: unknown[] };
  if (typeof n?.text === "string") return n.text;
  return Array.isArray(n?.content) ? n.content.map(words).join(" ") : "";
}

/** The rows of the page's one table, each as its cells' text. */
function tableRows(node: unknown): string[][] {
  const n = node as { type?: string; content?: unknown[] };
  if (n?.type === "table") return (n.content as unknown[]).map((row) => ((row as { content: unknown[] }).content ?? []).map((c) => words(c).trim()));
  for (const child of Array.isArray(n?.content) ? n.content : []) {
    const found = tableRows(child);
    if (found.length) return found;
  }
  return [];
}

// Check 5 of the plan: on 21 December Mr Arun records Sunita Mehta's ₹21,000 cheque for Kabir's October to December.
const KABIR: ReceiptData = {
  kind: "fee_receipt",
  number: "NGPS/FR/2026-27/0001",
  issued_on: "2026-12-21",
  school: "NextGen Public School",
  name: "Kabir Mehta",
  admission_no: "NG-0731",
  class_label: "5-B",
  session: "2026-27",
  received_on: "2026-12-21",
  way: "cheque",
  reference: "004512",
  payer: "Sunita Mehta",
  amount: 21000,
  recorded_by: "Arun Kumar",
  lines: [
    { month: "2026-10-01", head: "Tuition", amount: 5000 },
    { month: "2026-10-01", head: "Transport", amount: 2000 },
    { month: "2026-11-01", head: "Tuition", amount: 5000 },
    { month: "2026-11-01", head: "Transport", amount: 2000 },
    { month: "2026-12-01", head: "Tuition", amount: 5000 },
    { month: "2026-12-01", head: "Transport", amount: 2000 },
  ],
  status: "received",
  status_on: null,
  status_note: null,
  receipt_number: "NGPS/FR/2026-27/0001",
  receipt_issued_on: "2026-12-21",
};

describe("a fee receipt and its cancellation, as Rahat prints them", () => {
  it("check 5: Kabir's receipt NGPS/FR/2026-27/0001 lists each head of October to December, the ₹21,000 total in figures and words, and Sunita's cheque", () => {
    const page = receiptPage(KABIR);
    const text = words(page);
    expect(text).toContain("Fee receipt");
    expect(text).toContain("NGPS/FR/2026-27/0001");
    expect(text).toContain("21 December 2026");
    expect(text).toContain("Kabir Mehta");
    expect(text).toContain("NG-0731");
    expect(text).toContain("5-B");
    expect(text).toContain("Sunita Mehta");
    expect(text).toContain("Cheque no. 004512");
    expect(text).toContain("Arun Kumar");
    expect(text).toContain("₹21,000 (Rupees Twenty-One Thousand Only)");
    expect(tableRows(page)).toEqual([
      ["Month", "Fee head", "Amount"],
      ["October 2026", "Tuition", "₹5,000"],
      ["October 2026", "Transport", "₹2,000"],
      ["November 2026", "Tuition", "₹5,000"],
      ["November 2026", "Transport", "₹2,000"],
      ["December 2026", "Tuition", "₹5,000"],
      ["December 2026", "Transport", "₹2,000"],
      ["Total", "", "₹21,000"],
    ]);
    // A cheque's receipt says it stands once the bank clears it.
    expect(text).toContain("once the bank clears the payment");
  });

  it("check 5: when Kabir's cheque comes back, the cancellation names the receipt it replaces, the day the bank returned it, and that those months are owed again", () => {
    const page = cancellationPage({
      ...KABIR,
      kind: "fee_cancellation",
      number: "NGPS/FC/2026-27/0001",
      issued_on: "2026-12-28",
      status: "returned",
      status_on: "2026-12-27",
    });
    const text = words(page);
    expect(text).toContain("Fee receipt cancelled");
    expect(text).toContain("NGPS/FC/2026-27/0001");
    expect(text).toContain("NGPS/FR/2026-27/0001 of 21 December 2026");
    expect(text).toContain("The bank returned this payment on 27 December 2026.");
    expect(text).toContain("the months above are owed again");
    expect(tableRows(page).at(-1)).toEqual(["Total", "", "₹21,000"]);
  });

  it("a payment cancelled as recorded in error gives the reason Mr Arun typed", () => {
    const text = words(
      cancellationPage({ ...KABIR, kind: "fee_cancellation", number: "NGPS/FC/2026-27/0002", status: "cancelled", status_on: "2026-12-22", status_note: "Recorded twice" }),
    );
    expect(text).toContain("The payment was cancelled on 22 December 2026: Recorded twice.");
  });

  it("a cash receipt names no reference and an empty Class or payer prints a line to write on", () => {
    const text = words(receiptPage({ ...KABIR, way: "cash", reference: null, payer: null, class_label: null, amount: 550.5, lines: [{ month: "2026-12-01", head: "Tuition", amount: 550.5 }] }));
    expect(text).toContain("Paid by:  Cash");
    expect(text).toContain("Received from:  ____________");
    expect(text).toContain("Class and Section:  ____________");
    expect(text).toContain("₹550.50 (Rupees Five Hundred Fifty and Fifty Paise Only)");
  });

  it("files a receipt under the title the database gave it, and a cancellation under the receipt's number", () => {
    expect(feeIssueTitle(KABIR)).toBe("Fee receipt for Kabir Mehta");
    expect(feeIssueTitle({ ...KABIR, kind: "fee_cancellation" })).toBe("Cancelled: fee receipt NGPS/FR/2026-27/0001");
  });

  it("writes an amount in words the Indian way, in lakh and crore", () => {
    expect(amountInWords(21000)).toBe("Rupees Twenty-One Thousand Only");
    expect(amountInWords(1)).toBe("Rupees One Only");
    expect(amountInWords(105)).toBe("Rupees One Hundred Five Only");
    expect(amountInWords(150000)).toBe("Rupees One Lakh Fifty Thousand Only");
    expect(amountInWords(9999999.99)).toBe("Rupees Ninety-Nine Lakh Ninety-Nine Thousand Nine Hundred Ninety-Nine and Ninety-Nine Paise Only");
    expect(amountInWords(12_500_000)).toBe("Rupees One Crore Twenty-Five Lakh Only");
    expect(amountInWords(0.5)).toBe("Rupees Zero and Fifty Paise Only");
  });

  it("names each way and its reference, which every way but cash and card needs, as the database asks", () => {
    expect(paidBy("cheque", "004512")).toBe("Cheque no. 004512");
    expect(paidBy("demand_draft", "DD 7781")).toBe("Demand draft no. DD 7781");
    expect(paidBy("upi", "4325 1234 9876")).toBe("UPI, reference 4325 1234 9876");
    expect(paidBy("bank_transfer", "UTR 99")).toBe("Bank transfer, reference UTR 99");
    expect(paidBy("cash", null)).toBe("Cash");
    expect(paidBy("card", null)).toBe("Card");
    expect(["cash", "cheque", "demand_draft", "upi", "bank_transfer", "card"].filter((w) => wayNeedsReference(w as never))).toEqual([
      "cheque",
      "demand_draft",
      "upi",
      "bank_transfer",
    ]);
  });
});
