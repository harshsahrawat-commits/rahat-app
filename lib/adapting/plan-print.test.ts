/**
 * The week-two plan as the PDF the school keeps (plan-print.ts): the same
 * words as the document the heads read on the page (planText()), every word
 * escaped, nothing fetched from outside the page, and a real print on A4.
 */

import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { afterAll, describe, expect, it } from "vitest";
import { closePrinter, printPdf } from "@/lib/documents/print/pdf";
import { testLimit } from "@/lib/test-time";
import { makePlan, planText, type PlanInput } from "./plan";
import { planHtml, planTitle, printablePlan } from "./plan-print";

const input = (over: Partial<PlanInput> = {}): PlanInput => ({
  schoolName: "Green Valley School",
  madeOn: "2026-12-01",
  people: [
    { id: "p1", name: "Mrs Sharma", role: "Class teacher" },
    { id: "p2", name: "Mr Iyer", role: "Class teacher" },
    { id: "p3", name: "Ms Rao", role: "Class teacher" },
    { id: "p4", name: "Mr Mehta", role: "Class teacher" },
  ],
  sources: [
    { id: "s1", personId: "p1" },
    { id: "s2", personId: "p2" },
    { id: "s3", personId: "p3" },
    { id: "doc", personId: null },
  ],
  findings: [
    { id: "f1", sourceId: "s1", sentence: "The leave form is not used.", outcome: "written_down", place: null, gapWhy: null, ownerAnswer: null, libraryMark: null, sameAs: null },
    { id: "f2", sourceId: "s2", sentence: "Nobody uses the leave form.", outcome: "written_down", place: null, gapWhy: null, ownerAnswer: null, libraryMark: null, sameAs: "f1" },
    { id: "f3", sourceId: "s3", sentence: "The leave form is skipped.", outcome: "written_down", place: null, gapWhy: null, ownerAnswer: null, libraryMark: null, sameAs: "f1" },
    { id: "f4", sourceId: "doc", sentence: "The pass mark is 33 per cent.", outcome: "fits", place: "setting.pass_mark_percent", gapWhy: null, ownerAnswer: null, libraryMark: null, sameAs: null },
    { id: "f5", sourceId: "doc", sentence: "Payslips are made in Tally.", outcome: "gap", place: null, gapWhy: "a link to Tally", ownerAnswer: "not_planned", libraryMark: "new", sameAs: null },
    { id: "f6", sourceId: "doc", sentence: "Half-day leave is signed by the principal.", outcome: "fits", place: "leave", gapWhy: null, ownerAnswer: null, libraryMark: null, sameAs: null },
    { id: "f7", sourceId: "s1", sentence: "Half-day leave is signed by the vice principal.", outcome: "fits", place: "leave", gapWhy: null, ownerAnswer: null, libraryMark: null, sameAs: null },
  ],
  contradictions: [{ id: "c1", what: "Who signs half-day leave", findingIds: ["f6", "f7"], chosenFindingId: null }],
  fromDocuments: [{ place: "staff", text: "84 staff from the staff list." }],
  finance: ["Mr R. Verma"],
  access: ["Mr Verma in Accounts will be able to see every employee's payslip"],
  ...over,
});

/** The words of a page or a document, without markup, list markers or headings' hashes. */
const words = (s: string) =>
  s
    .replace(/<[^>]+>/g, " ")
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/[#•-]/g, " ")
    .split(/\s+/)
    .filter(Boolean);

afterAll(async () => {
  await closePrinter();
});

describe("the plan as the PDF the school keeps", () => {
  it("says what the document on the page says, in the same order, with the version it is", () => {
    const { plan } = makePlan(input());
    const html = planHtml(plan, 3);
    const text = planText(plan).replace("Made on 1 December 2026.", "Version 3, made on 1 December 2026.");
    expect(words(html)).toEqual(words(text));
    expect(html).toContain("(one Class teacher says so)");
    expect(html).toContain("Where the school said two things");
    expect(planTitle(plan, 3)).toBe("Version 3 of the plan for Green Valley School");
  });

  it("escapes every word the school gave, and fetches nothing from outside the page", async () => {
    const { plan } = makePlan(input({ schoolName: "St. Mary's <script>alert(1)</script>", finance: ['Mr "R" Verma & Co'] }));
    const page = await printablePlan(plan, 1);
    expect(page).not.toContain("<script>");
    expect(page).toContain("&lt;script&gt;");
    expect(page).toContain("Mr &quot;R&quot; Verma &amp; Co");
    expect(page).not.toMatch(/(src|href)=["']?https?:/);
    expect(page).not.toMatch(/url\(["']?https?:/);
  });

  const canPrint =
    Boolean(process.env.RAHAT_CHROME_PATH) ||
    (process.platform === "linux" && process.arch === "x64") ||
    (process.platform === "darwin" && existsSync("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"));
  const hasPdftotext = (() => {
    try {
      execFileSync("pdftotext", ["-v"], { stdio: "ignore" });
      return true;
    } catch {
      return false;
    }
  })();

  it.skipIf(!canPrint)("prints on A4, and the PDF reads as the plan", { timeout: testLimit(60_000) }, async () => {
    const { plan } = makePlan(input());
    const pdf = await printPdf(await printablePlan(plan, 2));
    const raw = Buffer.from(pdf).toString("latin1");
    expect(raw.startsWith("%PDF-")).toBe(true);
    // A4 is 595 by 842 points (Chromium writes 594.96 by 841.92).
    expect(raw).toMatch(/\/MediaBox\s*\[\s*0\s+0\s+59[45](?:\.\d+)?\s+84[12](?:\.\d+)?\s*\]/);
    if (hasPdftotext) {
      const read = execFileSync("pdftotext", ["-layout", "-", "-"], { input: Buffer.from(pdf) }).toString("utf8");
      expect(words(read)).toEqual(words(planHtml(plan, 2)));
    }
  });
});
