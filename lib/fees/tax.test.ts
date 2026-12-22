// The years of the fee certificate for income tax as the screens read them
// (docs/fees.md, part 9), from what fees_tax_years() answers.

import { describe, expect, it } from "vitest";
import { PARENT_COPY } from "@/app/parent/copy";
import { countsSoFar, taxSection, taxSpan, taxYearFrom, taxYears, taxYearView, taxYearWords } from "./tax";

const row = (over: Record<string, unknown> = {}) =>
  ({
    tax_year: 2026, state: "current", counted: 60000, unsaid: [],
    issue_id: "cert-1", number: "NGPS/FT/2026-27/0001", issued_on: "2027-04-03", paid_to: "2027-03-31", total: "60000.00", stands: true,
    ...over,
  }) as unknown as Parameters<typeof taxYears>[0][number];

describe("the tax years on Fees", () => {
  it("check 7: fees paid up to 31 March 2026 are a financial year under section 80C of the 1961 Act; from 1 April 2026 a tax year under section 123 of the 2025 Act", () => {
    expect(taxYearWords(2025)).toBe("Financial year 2025-26");
    expect(taxSection(2025)).toBe("section 80C(2)(xvii) of the Income-tax Act, 1961");
    expect(taxYearWords(2026)).toBe("Tax year 2026-27");
    expect(taxSection(2026)).toBe("section 123 of the Income-tax Act, 2025, read with paragraph 1(q) of Schedule XV");
  });

  it("a year is named by both its years, also over a century", () => {
    expect(taxSpan(2026)).toBe("2026-27");
    expect(taxSpan(2099)).toBe("2099-00");
  });

  it("Sunita sees Kabir's certificate with its number, day and total, and that it still stands", () => {
    expect(taxYears([row()])).toEqual([
      {
        year: 2026, state: "current", counted: 60000, unsaid: [],
        certificate: { id: "cert-1", number: "NGPS/FT/2026-27/0001", issuedOn: "2027-04-03", paidTo: "2027-03-31", total: 60000, stands: true },
      },
    ]);
  });

  it("a year with no certificate yet says so, and names the heads the school hasn't marked", () => {
    const [year] = taxYears([row({ state: "heads", counted: 0, unsaid: ["Transport"], issue_id: null, number: null, issued_on: null, paid_to: null, total: null, stands: null })]);
    expect(year).toEqual({ year: 2026, state: "heads", counted: 0, unsaid: ["Transport"], certificate: null });
  });

  it("one that was printed but never reached the family is offered again, never called up to date", () => {
    expect(taxYears([row({ state: "hidden", issue_id: null })])[0]).toMatchObject({ state: "due", certificate: null });
  });

  it("one made on 22 December 2026 counts so far; one made on 1 April 2027 counts the whole year", () => {
    expect(countsSoFar(2026, "2026-12-22")).toBe(true);
    expect(countsSoFar(2026, "2027-03-31")).toBe(false);
  });

  it("takes only a year", () => {
    expect([taxYearFrom("2026"), taxYearFrom(2026)]).toEqual([2026, 2026]);
    expect(["26", "2026-27", "1999", 2101, 2026.5, null, undefined, {}].map(taxYearFrom)).toEqual(Array(8).fill(null));
  });
});

// The words here are the family's, as the Fees page says them.
describe("what a year says on the family's Fees page", () => {
  const w = PARENT_COPY.fees.tax;
  const APRIL = "2027-04-03";
  const view = (over: Record<string, unknown>, today = APRIL) => taxYearView(taxYears([row(over)])[0], w, today);
  const none = { issue_id: null, number: null, issued_on: null, paid_to: null, total: null, stands: null };

  it("check 1: in April Sunita can get Kabir's certificate for the ₹60,000 that counts, then download it", () => {
    expect(view({ state: "due", ...none })).toEqual({ lines: ["₹60,000 of what was paid counts."], action: "get" });
    expect(view({})).toEqual({ lines: ["NGPS/FT/2026-27/0001 · ₹60,000 · Issued 3 April 2027"], action: "download" });
  });

  it("while the year runs, it says the certificate counts payments up to the day it is made", () => {
    expect(view({ state: "due", ...none }, "2027-03-31").lines[1]).toBe("The year is still running, so a certificate made now counts payments up to today.");
    expect(view({ state: "due", ...none }, "2027-04-01").lines).toHaveLength(1);
    expect(view({ issued_on: "2026-12-22", paid_to: "2026-12-22" }, "2026-12-22").lines[1]).toBe(
      "It counts payments up to 22 December 2026. One for the whole year can be made after 31 March.",
    );
  });

  it("check 4: while Transport isn't marked, no certificate is offered and the family is told to ask the office", () => {
    expect(view({ state: "heads", unsaid: ["Transport", "Annual charges"], ...none })).toEqual({
      lines: ["The school hasn't marked these fees for income tax yet: Transport, Annual charges. Ask its office, then get the certificate here."],
      action: null,
    });
    // One the family already has is still there to download.
    expect(view({ state: "heads", unsaid: ["Transport"] })).toMatchObject({ action: "download", lines: [expect.stringContaining("NGPS/FT/2026-27/0001"), expect.anything()] });
  });

  it("check 6: after the bank returns a cheque it counted, the family is told that certificate is no longer valid and can get a new one", () => {
    expect(view({ state: "due", counted: 45000, stands: false })).toEqual({
      lines: ["NGPS/FT/2026-27/0001 is no longer valid: a payment it counted was returned or cancelled.", "₹45,000 of what was paid counts."],
      action: "get",
    });
    expect(view({ state: "none", counted: 0, stands: false })).toEqual({
      lines: ["NGPS/FT/2026-27/0001 is no longer valid: a payment it counted was returned or cancelled.", "Nothing paid in this year counts for income tax."],
      action: null,
    });
    // Never offered for download once it is no longer valid.
    expect(view({ state: "heads", unsaid: ["Transport"], stands: false }).action).toBeNull();
  });

  it("check 5: when more was paid since, a new certificate that replaces the earlier one is offered", () => {
    expect(view({ state: "due", counted: 70000 })).toEqual({
      lines: ["NGPS/FT/2026-27/0001 is out of date: something it says has changed. A new certificate replaces it.", "₹70,000 of what was paid counts."],
      action: "get",
    });
  });

  it("Accounts changes Tuition to Not counted after Sunita has the certificate: she is told it is out of date, never only that nothing counts", () => {
    expect(view({ state: "none", counted: 0 })).toEqual({
      lines: ["NGPS/FT/2026-27/0001 is out of date: the fees it counted no longer count for income tax.", "Nothing paid in this year counts for income tax."],
      action: null,
    });
  });

  it("while one is being printed, nothing is offered twice", () => {
    expect(view({ state: "making", ...none })).toEqual({ lines: ["Being printed. Open Fees again in two minutes."], action: null });
  });
});
