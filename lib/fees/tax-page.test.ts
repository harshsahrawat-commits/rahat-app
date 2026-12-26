// The yearly fee certificate for income tax as it prints (docs/fees.md, part
// 9), from what fees_tax_certificate_data() returns, checked word by word.

import { describe, expect, it } from "vitest";
import { taxCertificatePage, taxCertificateTitle, type TaxCertificateData } from "./tax-page";

/** Every piece of text on a page, in order, one string. */
function words(node: unknown): string {
  const n = node as { text?: string; content?: unknown[] };
  if (typeof n?.text === "string") return n.text;
  return Array.isArray(n?.content) ? n.content.map(words).join(" ") : "";
}

/** Each table's rows, each as its cells' text. */
function tables(node: unknown): string[][][] {
  const n = node as { type?: string; content?: unknown[] };
  if (n?.type === "table") return [(n.content as unknown[]).map((row) => ((row as { content: unknown[] }).content ?? []).map((c) => words(c).trim()))];
  return (Array.isArray(n?.content) ? n.content : []).flatMap(tables);
}

// Checks 1 and 2 of the plan: from April 2026 to March 2027 NextGen received ₹60,000 of tuition for Kabir, part from each parent, and ₹24,000 of transport.
const KABIR: TaxCertificateData = {
  number: "NGPS/FT/2026-27/0001",
  issued_on: "2027-04-03",
  school: "NextGen Public School",
  name: "Kabir Mehta",
  admission_no: "NG-0731",
  class_label: "5-B",
  session: "2026-27",
  tax_year: 2026,
  paid_to: "2027-03-31",
  total: 60000,
  left_out: ["Transport"],
  replaces: null,
  receipts: [
    { number: "NGPS/FR/2026-27/0001", received_on: "2026-04-08", payer: "Sunita Mehta", amount: 15000 },
    { number: "NGPS/FR/2026-27/0214", received_on: "2026-12-21", payer: "Rohan Mehta", amount: 45000 },
  ],
  heads: [{ head: "Tuition", amount: 60000 }],
};

describe("the fee certificate for income tax, as Rahat prints it", () => {
  it("check 2: Kabir's certificate for 2026-27 says ₹60,000 of tuition was paid, in figures and words, and that transport isn't counted", () => {
    const page = taxCertificatePage(KABIR);
    const text = words(page);
    for (const said of [
      "Fee certificate for income tax",
      "NGPS/FT/2026-27/0001",
      "3 April 2027",
      "Kabir Mehta",
      "NG-0731",
      "5-B",
      "2026-27 (1 April 2026 to 31 March 2027)",
      "NextGen Public School certifies that it received these tuition fees for Kabir Mehta from 1 April 2026 to 31 March 2027.",
      "₹60,000 (Rupees Sixty Thousand Only)",
      "Also paid, but not counted here:  Transport",
    ]) {
      expect(text).toContain(said);
    }
    expect(tables(page)[0]).toEqual([
      ["Fee head", "Amount"],
      ["Tuition", "₹60,000"],
      ["Total", "₹60,000"],
    ]);
    expect(text).not.toContain("still running");
    expect(text).not.toContain("replaces");
  });

  it("lists each receipt it counted with who paid it, so each parent can claim what they paid themselves", () => {
    expect(tables(taxCertificatePage(KABIR))[1]).toEqual([
      ["Receipt number", "Received on", "Received from", "Amount counted"],
      ["NGPS/FR/2026-27/0001", "8 April 2026", "Sunita Mehta", "₹15,000"],
      ["NGPS/FR/2026-27/0214", "21 December 2026", "Rohan Mehta", "₹45,000"],
    ]);
  });

  it("check 7: the certificate for 2026-27 names section 123 of the Income-tax Act, 2025, and the one for 2025-26 section 80C of the 1961 Act", () => {
    const now = words(taxCertificatePage(KABIR));
    expect(now).toContain("Tax year");
    expect(now).toContain("section 123 of the Income-tax Act, 2025");
    expect(now).not.toContain("80C");
    const before = words(taxCertificatePage({ ...KABIR, tax_year: 2025, paid_to: "2026-03-31" }));
    expect(before).toContain("Financial year");
    expect(before).toContain("2025-26 (1 April 2025 to 31 March 2026)");
    expect(before).toContain("section 80C(2)(xvii) of the Income-tax Act, 1961");
    expect(before).not.toContain("section 123");
  });

  it("one made on 22 December 2026 says the year was still running and what isn't in it", () => {
    const text = words(taxCertificatePage({ ...KABIR, issued_on: "2026-12-22", paid_to: "2026-12-22" }));
    expect(text).toContain("from 1 April 2026 to 22 December 2026.");
    expect(text).toContain("Payments received after 22 December 2026 are not in it.");
  });

  it("one that replaces an earlier certificate names it, so nobody uses both", () => {
    expect(words(taxCertificatePage({ ...KABIR, number: "NGPS/FT/2026-27/0002", replaces: "NGPS/FT/2026-27/0001" }))).toContain(
      "This certificate replaces NGPS/FT/2026-27/0001. Use this one.",
    );
  });

  it("leaves a line to fill in where the school has no admission number, Class or payer on record, and drops the line on other fees when there were none", () => {
    const page = taxCertificatePage({ ...KABIR, admission_no: null, class_label: null, session: null, left_out: [], receipts: [{ ...KABIR.receipts[0], payer: null }] });
    expect(words(page).match(/____________/g)).toHaveLength(4);
    expect(words(page)).not.toContain("not counted here");
  });

  it("never says how much a parent may claim", () => {
    expect(words(taxCertificatePage(KABIR))).toContain("How much a parent may claim depends on their own return.");
    expect(words(taxCertificatePage(KABIR))).not.toMatch(/1,50,000|1\.5 lakh/);
  });

  it("is filed under the title the database gives it", () => {
    expect(taxCertificateTitle(KABIR)).toBe("Fee certificate for income tax 2026-27 for Kabir Mehta");
  });
});
