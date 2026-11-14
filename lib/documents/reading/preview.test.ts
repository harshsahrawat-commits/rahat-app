// What the server reads of an upload (preview.ts, kinds.ts): each kind goes
// to its reader, a text file's words in the encodings Windows saves them in,
// and the kinds the browser shows itself are never read here.

import { strToU8, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { UPLOAD_TYPES } from "../rules";
import { TEXT_CHARS, browserShows, readOnServer, viewKindOf } from "./kinds";
import { previewOf, readText } from "./preview";

describe("viewKindOf", () => {
  it("sends every upload kind to a reader, and the older formats to Open the file", () => {
    const kinds = Object.fromEntries(Object.keys(UPLOAD_TYPES).map((t) => [UPLOAD_TYPES[t as keyof typeof UPLOAD_TYPES], viewKindOf(t)]));
    expect(kinds).toEqual({ pdf: "pdf", jpg: "picture", png: "picture", webp: "picture", docx: "word", doc: "old", xlsx: "sheet", xls: "old", pptx: "slides", ppt: "old", txt: "text", csv: "sheet" });
    expect(viewKindOf("application/zip")).toBe("old");
    expect(["pdf", "picture", "old"].some((k) => readOnServer(k as never))).toBe(false);
  });

  it("opens only a PDF, a picture or a text file in a tab of its own, and saves every other kind under its name (#813)", () => {
    const shown = Object.fromEntries(Object.keys(UPLOAD_TYPES).map((t) => [UPLOAD_TYPES[t as keyof typeof UPLOAD_TYPES], browserShows(viewKindOf(t))]));
    expect(shown).toEqual({ pdf: true, jpg: true, png: true, webp: true, docx: false, doc: false, xlsx: false, xls: false, pptx: false, ppt: false, txt: true, csv: false });
  });
});

describe("readText", () => {
  it("reads UTF-8, and UTF-16 with its mark as Notepad may save it", () => {
    expect(readText(strToU8("Bring a cap.\nवार्षिक खेल दिवस"))).toEqual({ ok: true, preview: { kind: "text", text: "Bring a cap.\nवार्षिक खेल दिवस", cut: false } });
    const utf16 = new Uint8Array([0xff, 0xfe, ...Array.from("Hi ₹").flatMap((c) => [c.charCodeAt(0) & 0xff, c.charCodeAt(0) >> 8])]);
    expect(readText(utf16)).toEqual({ ok: true, preview: { kind: "text", text: "Hi ₹", cut: false } });
  });

  it("shows the first part of a long file and says so, and refuses a file that is not text", () => {
    const read = readText(strToU8("a".repeat(TEXT_CHARS + 10)));
    expect(read.ok && read.preview.kind === "text" && [read.preview.text.length, read.preview.cut]).toEqual([TEXT_CHARS, true]);
    expect(readText(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x00, 0x01]))).toEqual({ ok: false, problem: "unreadable" });
  });
});

describe("previewOf", () => {
  it("sends each kind to its reader, and reads no PDF, picture or older format", async () => {
    expect((await previewOf(strToU8("Name,Class\nAarav,8-B"), "text/csv")).ok).toBe(true);
    expect(await previewOf(zipSync({ "a.txt": strToU8("x") }), "application/vnd.openxmlformats-officedocument.presentationml.presentation")).toEqual({
      ok: false,
      problem: "unreadable",
    });
    for (const type of ["application/pdf", "image/png", "application/msword"]) {
      expect(await previewOf(strToU8("anything"), type)).toEqual({ ok: false, problem: "unreadable" });
    }
  });
});
