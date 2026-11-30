// What Rahat prints onto a signed document (pages.ts): everything a person
// typed is escaped; only a PNG or JPEG data address is placed as a
// signature photo; and, where Rahat can print (pdf.test.ts says where), a
// stamp with a Hindi name, the signatures page and the certificate print in
// Rahat's own fonts and append to a printed document, each file beginning
// with the one before.

import { existsSync } from "node:fs";
import { afterAll, describe, expect, it } from "vitest";
import { testLimit } from "@/lib/test-time";
import { closePrinter, printPdf } from "../print/pdf";
import { certificateHtml, signaturesPageHtml, stampHtml, typedNameSize, type CertificateRow } from "./pages";
import { appendPages, appendStamp, isPrefix, signaturesPageOf } from "./pdf";

const canPrint =
  Boolean(process.env.RAHAT_CHROME_PATH) ||
  (process.platform === "linux" && process.arch === "x64") ||
  (process.platform === "darwin" && existsSync("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"));

const AT = new Date("2026-11-11T04:12:00Z");

const ROW: CertificateRow = {
  place: 1,
  role: "Class teacher",
  typedName: "रीता शर्मा",
  email: "rita@dev-school.test",
  checkedBy: "emailed_code",
  agreedWords: 'I have read DEV/TC/2026-27/0004, "Transfer certificate", and I sign it as Class teacher.',
  answer: null,
  ip: "203.0.113.7",
  device: "Mozilla/5.0 (Macintosh)",
  signedAt: "2026-11-11T04:12:00Z",
  imageUsed: false,
  sha256: "ab".repeat(32),
};

afterAll(async () => {
  await closePrinter();
});

describe("the printed pieces", () => {
  it("escape everything a person typed", async () => {
    const stamp = await stampHtml({ font: "tinos", name: "<b>Ritu</b>", role: "Class & teacher", typedName: "<script>x</script>", signedAt: AT, image: null });
    expect(stamp).toContain("&lt;script&gt;x&lt;/script&gt;");
    expect(stamp).toContain("&lt;b&gt;Ritu&lt;/b&gt;, Class &amp; teacher");
    expect(stamp).not.toContain("<script>");
    const page = await signaturesPageHtml({ font: "tinos", number: "N/1", title: '"Quoted" <title>', places: [{ position: 1, role: "<i>Role</i>", name: null }] });
    expect(page).toContain("&quot;Quoted&quot; &lt;title&gt;");
    expect(page).toContain("1. &lt;i&gt;Role&lt;/i&gt;");
    const cert = await certificateHtml({
      font: "tinos",
      number: "N/1",
      title: "T",
      schoolName: "School <x>",
      issuedOn: "11 November 2026",
      sentBy: null,
      sentAt: null,
      completedAt: AT,
      rows: [{ ...ROW, device: "<img src=x onerror=alert(1)>" }],
    });
    expect(cert).toContain("&lt;img src=x onerror=alert(1)&gt;");
    expect(cert).toContain("School &lt;x&gt;");
  });

  it("place only a PNG or JPEG data address as a photo, else the typed name", async () => {
    const png = "data:image/png;base64,iVBORw0KGgo=";
    expect(await stampHtml({ font: "tinos", name: "R", role: "C", typedName: "Ritu", signedAt: AT, image: png })).toContain(`<img src="${png}"`);
    for (const image of ['data:image/svg+xml;base64,PHN2Zz4=', 'javascript:alert(1)', 'data:image/png;base64,abc"onerror="x']) {
      const html = await stampHtml({ font: "tinos", name: "R", role: "C", typedName: "Ritu", signedAt: AT, image });
      expect(html).not.toContain("<img");
      expect(html).toContain('<span class="typed" style="font-size:17pt">Ritu</span>');
    }
  });

  it("put the time in India's time on the stamp and the certificate", async () => {
    expect(await stampHtml({ font: "tinos", name: "Ritu", role: "Class teacher", typedName: "Ritu", signedAt: AT, image: null })).toContain(
      "Signed 11 November 2026, 9:42 am IST with Rahat",
    );
    const cert = await certificateHtml({
      font: "tinos",
      number: "N/1",
      title: "T",
      schoolName: "Dev School",
      issuedOn: "11 November 2026",
      sentBy: "Meera Principal",
      sentAt: "2026-11-11T03:00:00Z",
      completedAt: AT,
      rows: [ROW],
    });
    expect(cert).toContain("Sent for signing by Meera Principal on 11 November 2026, 8:30 am IST.");
    expect(cert).toContain("Completed on 11 November 2026, 9:42 am IST.");
  });
});

describe.runIf(canPrint)("printed and appended", () => {
  it("prints a Hindi name in Rahat's own fonts and appends stamp, signatures page and certificate, each file beginning with the one before", async () => {
    const sent = await printPdf(
      `<!doctype html><html><head><style>@page{size:A4;margin:20mm}</style></head><body><h1>Transfer certificate</h1></body></html>`,
    );
    const stamp = await printPdf(await stampHtml({ font: "tinos", name: "रीता शर्मा", role: "Class teacher", typedName: "रीता शर्मा", signedAt: AT, image: null }));
    const sigPage = await printPdf(
      await signaturesPageHtml({ font: "tinos", number: "DEV/TC/2026-27/0004", title: "Transfer certificate", places: [{ position: 1, role: "Class teacher", name: "रीता शर्मा" }] }),
    );
    const signed = await appendStamp(sent, stamp, { slot: 1, signaturesPage: sigPage });
    const cert = await printPdf(
      await certificateHtml({
        font: "tinos",
        number: "DEV/TC/2026-27/0004",
        title: "Transfer certificate",
        schoolName: "Dev School",
        issuedOn: "11 November 2026",
        sentBy: "Meera Principal",
        sentAt: "2026-11-11T03:00:00Z",
        completedAt: AT,
        rows: [ROW],
      }),
    );
    const final = await appendPages(signed, cert);
    expect(isPrefix(sent, signed)).toBe(true);
    expect(isPrefix(signed, final)).toBe(true);
    expect(await signaturesPageOf(final)).toBe(2);
    const text = Buffer.from(final).toString("latin1");
    // Rahat's Devanagari cut is embedded as a real font, never drawn shapes (#334).
    expect(text).toMatch(/\/BaseFont\s*\/[A-Z]{6}\+[A-Za-z0-9-]*Devanagari/);
    expect(text).not.toMatch(/\/Subtype\s*\/Type3/);
  }, testLimit(60_000));
});

describe("a long typed name on the stamp (#831)", () => {
  it("shrinks to fit, to a floor, and never grows past the usual size", () => {
    expect(typedNameSize("Ritu", 250)).toBe(17);
    expect(typedNameSize("Tarun Teacher TTarun Teacher Testst", 250)).toBeLessThan(17);
    expect(typedNameSize("Tarun Teacher TTarun Teacher Testst", 250)).toBeGreaterThanOrEqual(9);
    expect(typedNameSize("x".repeat(100), 250)).toBe(9);
  });

  it("puts the size on the typed name, and ends a name that still does not fit with an ellipsis", async () => {
    const html = await stampHtml({ font: "tinos", name: "R", role: "C", typedName: "x".repeat(100), signedAt: AT, image: null });
    expect(html).toContain('class="typed" style="font-size:9pt"');
    expect(html).toContain("text-overflow:ellipsis");
  });
});
