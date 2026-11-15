// Issue's printing (issue-print.ts): the check code's shape and hash, and an
// issued page printed with its strip along the bottom of every page (the
// owner's answer 1a of 3 November 2026). The print runs Chromium, so it runs
// where Rahat can print, as pdf.test.ts does: on Linux with the serverless
// build, on a Mac with Google Chrome, or wherever RAHAT_CHROME_PATH names a
// browser. ISSUE_PRINT_OUT, when set, names a folder the printed PDF is
// written to, to look at.

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { testLimit } from "@/lib/test-time";
import { qrPath } from "@/lib/admissions/poster";
import { CHECK_CODE_ALPHABET, CHECK_CODE_LENGTH, formatCheckCode, issuedBody, normalizeCheckCode } from "./issue";
import { checkAddress, hashCheckCode, issueStrip, makeCheckCode, STRIP_MARGIN } from "./issue-print";
import { printablePage } from "./print/page";
import { closePrinter, printPdf } from "./print/pdf";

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

const latin1 = (pdf: Uint8Array) => Buffer.from(pdf).toString("latin1");
const pages = (pdf: Uint8Array) => (latin1(pdf).match(/\/Type\s*\/Page(?![s\w])/g) ?? []).length;

describe("the check code", () => {
  it("is twelve characters from the alphabet without 0, O, 1 and I", () => {
    const seen = new Set<string>();
    for (let i = 0; i < 200; i++) {
      const code = makeCheckCode();
      expect(code).toHaveLength(CHECK_CODE_LENGTH);
      for (const c of code) expect(CHECK_CODE_ALPHABET).toContain(c);
      seen.add(code);
    }
    expect(seen.size).toBe(200);
    expect(CHECK_CODE_ALPHABET).not.toMatch(/[01IO]/);
  });

  it("is hashed as the database hashes it: sha256 of the code in hex", () => {
    expect(hashCheckCode("K7P29QXM4DHT")).toBe(createHash("sha256").update("K7P29QXM4DHT").digest("hex"));
    expect(hashCheckCode("K7P29QXM4DHT")).toMatch(/^[0-9a-f]{64}$/);
  });

  it("reads back as typed or scanned, with spaces, hyphens and small letters, and refuses what Rahat never gives", () => {
    expect(normalizeCheckCode("k7p2-9qxm-4dht")).toBe("K7P29QXM4DHT");
    expect(normalizeCheckCode(" K7P2 9QXM 4DHT ")).toBe("K7P29QXM4DHT");
    expect(normalizeCheckCode("K7P29QXM4DHT")).toBe("K7P29QXM4DHT");
    expect(normalizeCheckCode("K7P29QXM4DH")).toBeNull(); // eleven
    expect(normalizeCheckCode("K7P29QXM4DH0")).toBeNull(); // a zero
    expect(normalizeCheckCode("K7P29QXM4DHI")).toBeNull(); // an I
    expect(normalizeCheckCode("")).toBeNull();
    expect(normalizeCheckCode(42)).toBeNull();
    expect(normalizeCheckCode("x".repeat(65))).toBeNull();
  });

  it("is printed in three groups of four, and its QR opens the check page", () => {
    expect(formatCheckCode("K7P29QXM4DHT")).toBe("K7P2-9QXM-4DHT");
    expect(checkAddress("K7P29QXM4DHT")).toMatch(/\/check\/K7P29QXM4DHT$/);
  });
});

describe("the strip along the bottom of every page", () => {
  it("names the number, the school and date, the code and the page, all escaped, with the QR of the check address", async () => {
    const strip = await issueStrip({
      number: "GVPS/CT/2026-27/0007",
      schoolName: "St. Mary's <School> & Co",
      issuedOn: "3 November 2026",
      code: "K7P29QXM4DHT",
      font: "tinos",
    });
    expect(strip).toContain("GVPS/CT/2026-27/0007");
    expect(strip).toContain("Issued by St. Mary&#39;s &lt;School&gt; &amp; Co on 3 November 2026");
    expect(strip).not.toContain("<School>");
    expect(strip).toContain("K7P2-9QXM-4DHT");
    expect(strip).toContain('<span class="pageNumber"></span>');
    expect(strip).toContain('<span class="totalPages"></span>');
    expect(strip).toContain(qrPath(checkAddress("K7P29QXM4DHT")).d);
    expect(strip).toContain("@font-face");
  });

  it("says a document printed for signing was sent for signing, valid only once everyone has signed, never issued", async () => {
    const strip = await issueStrip({
      number: "GVPS/TC/2026-27/0003",
      schoolName: "St. Mary's <School>",
      issuedOn: "12 November 2026",
      code: "K7P29QXM4DHT",
      font: "tinos",
      sentForSigning: true,
    });
    expect(strip).toContain("GVPS/TC/2026-27/0003");
    expect(strip).toContain("Sent for signing by St. Mary&#39;s &lt;School&gt; on 12 November 2026. Valid only once everyone has signed");
    expect(strip).not.toContain("Issued by");
    expect(strip).toContain("K7P2-9QXM-4DHT");
  });
});

describe.skipIf(!canPrint)("an issued page, printed", () => {
  afterAll(async () => {
    await closePrinter();
  });

  it("carries the strip on every page, in embedded fonts, with the number and date filled in", { timeout: testLimit(120_000) }, async () => {
    const para = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });
    const body = {
      type: "doc",
      content: [
        { type: "heading", attrs: { level: 1, textAlign: null }, content: [{ type: "text", text: "Bonafide certificate" }] },
        {
          type: "paragraph",
          content: [
            { type: "text", text: "No. " },
            { type: "field", attrs: { key: "card.number", label: "Number, given when issued" } },
            { type: "text", text: "   Date: " },
            { type: "field", attrs: { key: "card.date", label: "Date of issue, given when issued" } },
          ],
        },
        para("This is to certify that Aarav Test is a bonafide student of this school, studying in Class 4-A in the session 2026-27."),
        { type: "pageBreak" },
        para("A second page, so the strip shows it is page 2 of 2."),
      ],
    };
    const html = await printablePage({
      title: "Bonafide certificate, Aarav Test",
      body: issuedBody(body, { number: "GVPS/CT/2026-27/0007", date: "3 November 2026" }),
      font: "tinos",
      letterhead: null,
      strip: STRIP_MARGIN,
    });
    const footer = await issueStrip({
      number: "GVPS/CT/2026-27/0007",
      schoolName: "Green Valley Public School",
      issuedOn: "3 November 2026",
      code: "K7P29QXM4DHT",
      font: "tinos",
    });
    const pdf = await printPdf(html, { footer });
    if (process.env.ISSUE_PRINT_OUT) writeFileSync(path.join(process.env.ISSUE_PRINT_OUT, "issued.pdf"), pdf);
    expect(pages(pdf)).toBe(2);
    expect(latin1(pdf)).not.toMatch(/\/Subtype\s*\/Type3/);
    if (hasPdftotext) {
      const dir = mkdtempSync(path.join(tmpdir(), "rahat-issue-"));
      const file = path.join(dir, "issued.pdf");
      writeFileSync(file, pdf);
      const text = execFileSync("pdftotext", ["-layout", file, "-"], { encoding: "utf8" });
      expect(text).toContain("No. GVPS/CT/2026-27/0007");
      expect(text).toContain("Date: 3 November 2026");
      expect(text).toContain("Issued by Green Valley Public School on 3 November 2026");
      expect(text).toContain("K7P2-9QXM-4DHT");
      expect(text).toContain("Page 1 of 2");
      expect(text).toContain("Page 2 of 2");
      expect(text).not.toContain("given when issued");
    }
  });
});
