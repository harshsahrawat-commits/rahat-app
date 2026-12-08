// The download kinds' file names and the header that saves them (downloads.ts).

import { describe, expect, it } from "vitest";
import { attachmentHeader, DOCUMENT_DOWNLOADS, downloadName, downloadsFor, isDownloadKind, isSheetDownload, nameFromHeader, SHEET_DOWNLOADS, SLIDES_DOWNLOADS } from "./downloads";
import { DOWNLOAD_WORDS } from "../words";

describe("the file's name", () => {
  it("is the document's title without the characters a computer refuses in a name, with its extension", () => {
    expect(downloadName("PTM letter, Term 2", "pdf")).toBe("PTM letter, Term 2.pdf");
    expect(downloadName('Fees: 8/B "final" <v2>?', "docx")).toBe("Fees 8 B final v2.docx");
    expect(downloadName("  ...  ", "docx")).toBe("Document.docx");
    expect(downloadName("x".repeat(150), "pdf")).toBe(`${"x".repeat(100)}.pdf`);
    expect(downloadName("वार्षिक खेल दिवस", "pdf")).toBe("वार्षिक खेल दिवस.pdf");
    expect(downloadName("Unit Test 2 - Marks", "csv")).toBe("Unit Test 2 - Marks.csv");
  });

  it("travels in the header exactly, Hindi included, with an English-letters copy for old browsers", () => {
    const header = attachmentHeader("वार्षिक खेल दिवस (2026).pdf");
    expect(header.startsWith('attachment; filename="')).toBe(true);
    expect(header).not.toMatch(/filename="[^"]*[^\x20-\x7e]/);
    expect(nameFromHeader(header)).toBe("वार्षिक खेल दिवस (2026).pdf");
    expect(nameFromHeader('attachment; filename="plain.pdf"')).toBe("plain.pdf");
    expect(nameFromHeader(null)).toBeNull();
  });

  it("shows Mrs Sharma only PDF and Word under Download on her letter on 10 December", () => {
    expect(DOCUMENT_DOWNLOADS).toEqual(["pdf", "docx"]);
    expect(downloadsFor("document").map((kind) => DOWNLOAD_WORDS.kinds[kind].label)).toEqual(["PDF", "Word"]);
    // The menu words hold no label for plain text either.
    expect(Object.keys(DOWNLOAD_WORDS.kinds)).not.toContain("txt");
  });

  it("knows only a document's two kinds, a sheet's two and a presentation's", () => {
    expect(["pdf", "docx", "xlsx", "csv", "pptx"].every(isDownloadKind)).toBe(true);
    expect(isDownloadKind("txt")).toBe(false);
    expect(downloadName("PTM: 4-A", "pptx")).toBe("PTM 4-A.pptx");
    expect(downloadsFor("document")).toEqual(DOCUMENT_DOWNLOADS);
    expect(downloadsFor("sheet")).toEqual(SHEET_DOWNLOADS);
    expect(downloadsFor("slides")).toEqual(SLIDES_DOWNLOADS);
    expect(downloadsFor("upload")).toEqual([]);
    expect(DOCUMENT_DOWNLOADS.some(isSheetDownload)).toBe(false);
    expect(SHEET_DOWNLOADS.every(isSheetDownload)).toBe(true);
    expect(isDownloadKind("exe")).toBe(false);
    expect(isDownloadKind("toString")).toBe(false);
  });
});
