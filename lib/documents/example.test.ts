import { describe, expect, it } from "vitest";
import { bytesAreType, EXAMPLE_ACCEPT, EXAMPLE_MAX_BYTES, exampleProblem, examplePath, exampleTypeOf, isExampleType, WORD_TYPE } from "./example";
import { UPLOAD_TYPES } from "./rules";

/**
 * The rules for the school's own card as an example ("Show Rahat your card",
 * pull request 8): the kinds of file, the size, where it is stored, and the
 * look at its first bytes before the server reads it.
 */

describe("the kinds of file an example may be", () => {
  it("are a PDF, a photo or a Word file, each a kind the bucket already takes", () => {
    for (const type of ["application/pdf", "image/jpeg", "image/png", "image/webp", WORD_TYPE]) {
      expect(isExampleType(type)).toBe(true);
      expect(Object.keys(UPLOAD_TYPES)).toContain(type);
    }
    for (const type of ["application/msword", "text/plain", "image/gif", "", null]) expect(isExampleType(type)).toBe(false);
    expect(EXAMPLE_ACCEPT).toContain(".docx");
    expect(EXAMPLE_ACCEPT).toContain(".jpeg");
  });

  it("are read from the browser's word when it agrees with the ending, and from the ending otherwise", () => {
    expect(exampleTypeOf({ name: "card.pdf", type: "application/pdf" })).toBe("application/pdf");
    expect(exampleTypeOf({ name: "Card.DOCX", type: "" })).toBe(WORD_TYPE);
    expect(exampleTypeOf({ name: "photo.jpeg", type: "" })).toBe("image/jpeg");
    expect(exampleTypeOf({ name: "card.pdf", type: "image/png" })).toBe("application/pdf");
    expect(exampleTypeOf({ name: "card", type: "image/webp" })).toBe("image/webp");
    expect(exampleTypeOf({ name: "card.doc", type: "application/msword" })).toBeNull();
  });

  it("are refused by kind, emptiness and size, up to 10 MB", () => {
    expect(exampleProblem({ type: "application/pdf", size: 1000 })).toBeNull();
    expect(exampleProblem({ type: "application/pdf", size: EXAMPLE_MAX_BYTES })).toBeNull();
    expect(exampleProblem({ type: "application/pdf", size: EXAMPLE_MAX_BYTES + 1 })).toBe("size");
    expect(exampleProblem({ type: "application/pdf", size: 0 })).toBe("empty");
    expect(exampleProblem({ type: "application/pdf", size: Number.NaN })).toBe("empty");
    expect(exampleProblem({ type: "text/csv", size: 10 })).toBe("type");
  });
});

describe("where an example is stored", () => {
  it("is the school's examples folder, under its own ending, which uploads are never erased from", () => {
    expect(examplePath("s1", "f1", "application/pdf")).toBe("s1/examples/f1.pdf");
    expect(examplePath("s1", "f1", "image/jpeg")).toBe("s1/examples/f1.jpg");
    expect(examplePath("s1", "f1", WORD_TYPE)).toBe("s1/examples/f1.docx");
  });
});

describe("the first bytes of what arrived", () => {
  const b = (...xs: (number | string)[]) => new Uint8Array(xs.flatMap((x) => (typeof x === "string" ? [...Buffer.from(x)] : [x])));

  it("match the kind the browser said", () => {
    expect(bytesAreType(b("%PDF-1.7"), "application/pdf")).toBe(true);
    expect(bytesAreType(b(0xff, 0xd8, 0xff, 0xe0), "image/jpeg")).toBe(true);
    expect(bytesAreType(b(0x89, "PNG", 0x0d, 0x0a, 0x1a, 0x0a), "image/png")).toBe(true);
    expect(bytesAreType(b("RIFF", 0, 0, 0, 0, "WEBPVP8 "), "image/webp")).toBe(true);
    expect(bytesAreType(b("PK", 0x03, 0x04), WORD_TYPE)).toBe(true);
  });

  it("or the file is not what it claims", () => {
    expect(bytesAreType(b("<html>"), "application/pdf")).toBe(false);
    expect(bytesAreType(b("%PDF-1.7"), "image/jpeg")).toBe(false);
    expect(bytesAreType(b("RIFF", 0, 0, 0, 0, "WAVE"), "image/webp")).toBe(false);
    expect(bytesAreType(b(), WORD_TYPE)).toBe(false);
  });
});
