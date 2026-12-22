// Reading the Record payment and Cancel forms on a child's fees page
// (docs/fees.md, part 4) before the database decides.

import { describe, expect, it } from "vitest";
import { amountBox, cancelFrom, dayFrom, lineKey, linesTotal, paymentFrom } from "./payment-form";

const TUITION = "11111111-1111-4111-8111-111111111111";
const TRANSPORT = "22222222-2222-4222-8222-222222222222";
const TODAY = "2026-12-21";

function form(fields: [string, string][]): FormData {
  const f = new FormData();
  for (const [k, v] of fields) f.append(k, v);
  return f;
}

/** Sunita's ₹21,000 cheque for Kabir's October to December, tuition ₹5,000 and transport ₹2,000 a month (check 5). */
function kabirsCheque(extra: [string, string][] = []): FormData {
  const lines: [string, string][] = [];
  for (const month of ["2026-10-01", "2026-11-01", "2026-12-01"]) {
    lines.push(["line", lineKey(month, TUITION)], [amountBox(month, TUITION), "5,000"]);
    lines.push(["line", lineKey(month, TRANSPORT)], [amountBox(month, TRANSPORT), "₹2000"]);
  }
  return form([...lines, ["way", "cheque"], ["reference", " 004512 "], ["payer", "Sunita  Mehta"], ["received_on", TODAY], ...extra]);
}

describe("reading a payment as Mr Arun types it", () => {
  it("check 5: Sunita's cheque for Kabir's October to December reads as six lines adding up to ₹21,000", () => {
    const got = paymentFrom(kabirsCheque(), TODAY);
    expect(got.ok).toBe(true);
    if (!got.ok) return;
    expect(got.payment).toMatchObject({ receivedOn: TODAY, way: "cheque", reference: "004512", payer: "Sunita Mehta" });
    expect(got.payment.lines).toHaveLength(6);
    expect(got.payment.lines[0]).toEqual({ head_id: TUITION, month: "2026-10-01", amount: "5000" });
    expect(linesTotal(got.payment.lines)).toBe(21000);
  });

  it("an amount box left beside an unticked line pays nothing for it", () => {
    const f = form([
      ["line", lineKey("2026-10-01", TUITION)],
      [amountBox("2026-10-01", TUITION), "5000"],
      [amountBox("2026-10-01", TRANSPORT), "2000"],
      ["way", "cash"],
      ["received_on", TODAY],
    ]);
    const got = paymentFrom(f, TODAY);
    expect(got.ok && got.payment.lines).toEqual([{ head_id: TUITION, month: "2026-10-01", amount: "5000" }]);
    expect(got.ok && got.payment.reference).toBeNull();
  });

  it("keeps paise, so a part payment of ₹1,500.50 reaches the database as 1500.50", () => {
    const f = form([["line", lineKey("2026-12-01", TUITION)], [amountBox("2026-12-01", TUITION), "1500.5"], ["way", "card"], ["received_on", TODAY]]);
    const got = paymentFrom(f, TODAY);
    expect(got.ok && got.payment.lines[0].amount).toBe("1500.50");
  });

  it("refuses nothing ticked, an empty, zero or wrong amount, a cheque with no number, a day after today and a payer past 100 letters", () => {
    expect(paymentFrom(form([["way", "cash"], ["received_on", TODAY]]), TODAY)).toEqual({ ok: false, error: "lines" });
    const line: [string, string] = ["line", lineKey("2026-12-01", TUITION)];
    const box = amountBox("2026-12-01", TUITION);
    expect(paymentFrom(form([line, [box, ""], ["way", "cash"], ["received_on", TODAY]]), TODAY)).toEqual({ ok: false, error: "amount" });
    expect(paymentFrom(form([line, [box, "0"], ["way", "cash"], ["received_on", TODAY]]), TODAY)).toEqual({ ok: false, error: "amount" });
    expect(paymentFrom(form([line, [box, "12.345"], ["way", "cash"], ["received_on", TODAY]]), TODAY)).toEqual({ ok: false, error: "amount" });
    expect(paymentFrom(form([line, [box, "100"], ["way", "gold"], ["received_on", TODAY]]), TODAY)).toEqual({ ok: false, error: "way" });
    expect(paymentFrom(form([line, [box, "100"], ["way", "cheque"], ["reference", "  "], ["received_on", TODAY]]), TODAY)).toEqual({ ok: false, error: "reference" });
    expect(paymentFrom(form([line, [box, "100"], ["way", "upi"], ["reference", "x".repeat(101)], ["received_on", TODAY]]), TODAY)).toEqual({ ok: false, error: "reference" });
    expect(paymentFrom(form([line, [box, "100"], ["way", "cash"], ["received_on", "2026-12-22"]]), TODAY)).toEqual({ ok: false, error: "day" });
    expect(paymentFrom(form([line, [box, "100"], ["way", "cash"], ["received_on", "2026-02-30"]]), TODAY)).toEqual({ ok: false, error: "day" });
    expect(paymentFrom(form([line, [box, "100"], ["way", "cash"], ["received_on", TODAY], ["payer", "y".repeat(101)]]), TODAY)).toEqual({ ok: false, error: "payer" });
    expect(paymentFrom(form([["line", "2026-12-15|" + TUITION], [box, "100"], ["way", "cash"], ["received_on", TODAY]]), TODAY)).toEqual({ ok: false, error: "lines" });
  });

  it("reads a real calendar day only", () => {
    expect(dayFrom("2026-12-21")).toBe("2026-12-21");
    expect(dayFrom("2028-02-29")).toBe("2028-02-29");
    expect(dayFrom("2027-02-29")).toBeNull();
    expect(dayFrom("21/12/2026")).toBeNull();
  });
});

describe("reading a payment marked returned or cancelled", () => {
  it("check 5: Kabir's cheque returned by the bank on 27 December needs no reason", () => {
    expect(cancelFrom(form([["status", "returned"], ["on", "2026-12-27"]]), "2026-12-28")).toEqual({ ok: true, status: "returned", on: "2026-12-27", note: null });
  });

  it("a cancellation needs its reason, up to 300 letters, and neither is dated after today", () => {
    expect(cancelFrom(form([["status", "cancelled"], ["on", TODAY]]), TODAY)).toEqual({ ok: false, error: "note" });
    expect(cancelFrom(form([["status", "cancelled"], ["on", TODAY], ["note", "z".repeat(301)]]), TODAY)).toEqual({ ok: false, error: "note" });
    expect(cancelFrom(form([["status", "cancelled"], ["on", TODAY], ["note", " Recorded twice "]]), TODAY)).toEqual({
      ok: true,
      status: "cancelled",
      on: TODAY,
      note: "Recorded twice",
    });
    expect(cancelFrom(form([["status", "returned"], ["on", "2026-12-22"]]), TODAY)).toEqual({ ok: false, error: "day" });
    expect(cancelFrom(form([["status", "received"], ["on", TODAY]]), TODAY)).toEqual({ ok: false, error: "standing" });
  });
});
