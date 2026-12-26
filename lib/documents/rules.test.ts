import { describe, expect, it } from "vitest";
import {
  UPLOAD_ACCEPT,
  UPLOAD_MAX_BYTES,
  UPLOAD_TYPES,
  cleanAnchor,
  cleanFileName,
  cleanText,
  copyTitle,
  isDocumentBody,
  isUploadType,
  titleFromFileName,
  uploadPath,
  uploadProblem,
  uploadTypeOf,
} from "./rules";
import { readFileSync } from "node:fs";

/**
 * The Workspace's rules as the screens and the server check them before
 * anything is sent. The database checks each again; here the copies must
 * agree with it (the bucket's types and size, the folder record_upload()
 * expects).
 */

const migration = readFileSync("supabase/migrations/20261101200000_documents_core.sql", "utf8");

describe("the upload rules", () => {
  it("take exactly the bucket's types, up to its 25 MB", () => {
    const bucket = migration.slice(migration.indexOf("insert into storage.buckets"), migration.indexOf("on conflict (id) do nothing"));
    const types = [...bucket.matchAll(/'([a-z]+\/[a-z0-9.+-]+)'/g)].map((m) => m[1]).sort();
    expect(Object.keys(UPLOAD_TYPES).sort()).toEqual(types);
    expect(bucket).toContain(String(UPLOAD_MAX_BYTES));
    expect(UPLOAD_ACCEPT).toContain(".docx");
    expect(UPLOAD_ACCEPT).toContain("application/pdf");
  });

  it("store an upload in the person's own folder, as record_upload() looks for it", () => {
    expect(uploadPath("s1", "u1", "f1", "application/pdf")).toBe("s1/uploads/u1/f1.pdf");
    expect(uploadPath("s1", "u1", "f1", "application/vnd.openxmlformats-officedocument.wordprocessingml.document")).toBe("s1/uploads/u1/f1.docx");
    expect(migration).toContain("p_school_id::text || '/uploads/' || v_me::text || '/' || p_file_id::text || '.'");
  });

  it("say what is wrong with the files chosen", () => {
    const pdf = { type: "application/pdf", size: 1000 };
    expect(uploadProblem([])).toBe("none");
    expect(uploadProblem(Array.from({ length: 11 }, () => pdf))).toBe("too_many");
    expect(uploadProblem([{ type: "image/heic", size: 10 }])).toBe("type");
    expect(uploadProblem([{ type: "text/csv", size: 0 }])).toBe("empty");
    expect(uploadProblem([{ type: "text/csv", size: UPLOAD_MAX_BYTES + 1 }])).toBe("size");
    expect(uploadProblem([pdf, { type: "text/csv", size: UPLOAD_MAX_BYTES }])).toBeNull();
    expect(isUploadType("toString")).toBe(false);
  });

  it("go by the file's ending where browsers disagree about its kind", () => {
    expect(uploadTypeOf({ name: "Circular.pdf", type: "application/pdf" })).toBe("application/pdf");
    // Windows calls a CSV file an Excel file.
    expect(uploadTypeOf({ name: "fees.csv", type: "application/vnd.ms-excel" })).toBe("text/csv");
    expect(uploadTypeOf({ name: "Marks 8-B.XLSX", type: "" })).toBe("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    expect(uploadTypeOf({ name: "Crest.JPEG", type: "" })).toBe("image/jpeg");
    expect(uploadTypeOf({ name: "scan", type: "image/png" })).toBe("image/png");
    expect(uploadTypeOf({ name: "photo.heic", type: "image/heic" })).toBeNull();
    expect(uploadTypeOf({ name: "page.html", type: "text/html" })).toBeNull();
  });
});

describe("titles and names", () => {
  it("trim a title and refuse an empty or too long one", () => {
    expect(cleanText("  PTM   letter ", 200)).toBe("PTM letter");
    expect(cleanText("   ", 200)).toBeNull();
    // An invisible zero character from pasted text is dropped, not sent on to fail in the database (#1013).
    expect(cleanText("PTM\u0000 letter", 200)).toBe("PTM letter");
    expect(cleanText("\u0000\u0000", 200)).toBeNull();
    expect(cleanText("Half-yearly\u000cClass IV", 200)).toBe("Half-yearly Class IV");
    expect(cleanText("x".repeat(201), 200)).toBeNull();
    expect(cleanText(42, 200)).toBeNull();
  });

  it("make an upload's title from its file name, and a copy's title that still fits", () => {
    expect(titleFromFileName("Circular 12 - PTM.docx")).toBe("Circular 12 - PTM");
    expect(titleFromFileName(".pdf")).toBe(".pdf");
    expect(copyTitle("Report")).toBe("Report (copy)");
    expect(copyTitle("x".repeat(200))).toHaveLength(200);
    expect(cleanFileName("  ")).toBe("Untitled file");
    expect(cleanFileName("a\u0007b.pdf")).toBe("ab.pdf");
    expect(cleanFileName("y".repeat(250))).toHaveLength(200);
  });
});

describe("a document's body", () => {
  it("is Rahat's own JSON: a doc with a list of blocks, at most 2 MB", () => {
    expect(isDocumentBody({ type: "doc", content: [] })).toBe(true);
    expect(isDocumentBody({ type: "doc" })).toBe(false);
    expect(isDocumentBody({ type: "paragraph", content: [] })).toBe(false);
    expect(isDocumentBody([])).toBe(false);
    expect(isDocumentBody(null)).toBe(false);
    expect(isDocumentBody({ type: "doc", content: [{ type: "paragraph", text: "x".repeat(2_100_000) }] })).toBe(false);
    // Under the limit as JSON, over it as the database counts it (#1590).
    expect(isDocumentBody({ type: "doc", content: Array.from({ length: 32_000 }, () => ({ type: "paragraph", content: [{ type: "text", text: "a" }] })) })).toBe(false);
  });
});

describe("a comment's anchor", () => {
  it("keeps the block and the quoted words, and refuses anything else", () => {
    expect(cleanAnchor(undefined)).toEqual({});
    expect(cleanAnchor({ block: "b1", quote: "the fees" })).toEqual({ block: "b1", quote: "the fees" });
    expect(cleanAnchor({ block: 3 })).toBeNull();
    expect(cleanAnchor("b1")).toBeNull();
    expect(cleanAnchor({ quote: "q".repeat(900) })!.quote).toHaveLength(500);
  });
});
