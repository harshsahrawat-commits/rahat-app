import { describe, expect, it } from "vitest";
import { payslipView, type PayslipRow } from "./payslip";
import { payslipHtml, payslipTitle, printablePayslip } from "./print";
import { PAY_WORDS } from "./words";

/**
 * The printable payslip (docs/pay.md, pull request 2): what it holds, that
 * every word from the database is escaped, and that it asks nothing of the
 * network. The printing itself is proven in lib/documents/print/pdf.test.ts.
 */

const ROW: PayslipRow = {
  id: "aaaaaaaa-0000-4000-8000-0000000000a1",
  month: "2026-10-01",
  version: 2,
  paid_on: "2026-11-01",
  net: 42000,
  gross: 50000,
  deductions: 8000,
  lines: [
    { label: "Basic pay", amount: 30000, side: "earning" },
    { label: "HRA", amount: 20000, side: "earning" },
    { label: "PF", amount: 3600, side: "deduction" },
    { label: "TDS", amount: 4400, side: "deduction" },
  ],
  adds_up: true,
  sheet_code: "EMP-014",
  created_at: "2026-11-01T20:00:00Z",
};

const PRINTED = { school: "Dev Public School", person: "Asha Verma", view: payslipView(ROW), replacedOn: null };

describe("the printable payslip", () => {
  it("holds the school, the person, the month, the lines with their totals and the net", () => {
    const html = payslipHtml(PRINTED, "");
    expect(html).toContain("Dev Public School");
    expect(html).toContain("Payslip for October 2026");
    expect(html).toContain("Asha Verma");
    expect(html).toContain("EMP-014");
    expect(html).toContain("<th>Paid on</th><td>1 November 2026</td>");
    for (const words of ["Basic pay", "₹30,000", "HRA", "₹20,000", "Gross pay", "₹50,000", "PF", "₹3,600", "TDS", "₹4,400", "Total deductions", "₹8,000", "Net pay", "₹42,000"]) {
      expect(html).toContain(words);
    }
    // Recorded at 1:30 am on 2 November in India.
    expect(html).toContain("Recorded on Rahat on 2 November 2026.");
    expect(html).not.toContain(PAY_WORDS.doesNotAddUpShort);
    expect(html).not.toContain(PAY_WORDS.noLines.replaceAll("'", "&#39;"));
  });

  it("says when the figures do not add up, and when there are no lines", () => {
    // Its apostrophes are escaped like every other word on the page.
    expect(payslipHtml({ ...PRINTED, view: payslipView({ ...ROW, adds_up: false }) }, "")).toContain(PAY_WORDS.doesNotAddUp.replaceAll("'", "&#39;"));
    const ticked = payslipHtml({ ...PRINTED, view: payslipView({ ...ROW, lines: [], gross: null, deductions: null, net: null, adds_up: null, paid_on: null }) }, "");
    expect(ticked).toContain(PAY_WORDS.noLines.replaceAll("'", "&#39;"));
    expect(ticked).toContain(PAY_WORDS.notPaid);
    expect(ticked).not.toContain(PAY_WORDS.net);
    expect(ticked).not.toContain(PAY_WORDS.doesNotAddUpShort);
  });

  it("says so on a version a later correction replaced, and says nothing on the one in force", () => {
    const replaced = payslipHtml({ ...PRINTED, replacedOn: "2026-11-03" }, "");
    expect(replaced).toContain(PAY_WORDS.replaced("3 November 2026").replaceAll("'", "&#39;"));
    expect(payslipHtml(PRINTED, "")).not.toContain("Not the payslip in force");
  });

  it("escapes every word that came from the database", () => {
    const html = payslipHtml(
      {
        school: "<b>School</b>",
        person: `Asha "Verma" <script>alert(1)</script>`,
        view: payslipView({ ...ROW, sheet_code: "<i>7</i>", lines: [{ label: "<img src=x onerror=alert(1)>", amount: 10, side: "earning" }] }),
        replacedOn: null,
      },
      "",
    );
    expect(html).not.toMatch(/<script|<img|<b>|<i>/);
    expect(html).toContain("&lt;script&gt;");
    expect(html).toContain("&lt;img src=x onerror=alert(1)&gt;");
    expect(html).toContain("Asha &quot;Verma&quot;");
  });

  it("is named by the month and the person, and by the month alone for someone with no name yet", () => {
    expect(payslipTitle(PRINTED)).toBe("Payslip, October 2026, Asha Verma");
    expect(payslipTitle({ ...PRINTED, person: " " })).toBe("Payslip, October 2026");
  });

  it("carries its fonts inside it, so the printer asks nothing of the network", async () => {
    const html = await printablePayslip(PRINTED);
    expect(html).toContain("@font-face");
    expect(html).toContain("data:font/woff2;base64,");
    expect(html).not.toMatch(/(src|href)=["']?https?:/);
    expect(html).not.toMatch(/url\(["']?https?:/);
  });
});
