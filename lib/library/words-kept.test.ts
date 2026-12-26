import { describe, expect, it } from "vitest";
import { findHeadings, readColumns, readRows } from "./sheet";
import { libraryWords } from "./words-kept";

/** A book's words, kept one way however they came in (docs/library.md, part 5). */

const ONE = "रेत के जहा\u095b";
const TWO = "रेत के जहा\u091c\u093c";

describe("a book's words as the library keeps them", () => {
  it("one space between and none around", () => {
    expect(libraryWords("  The \n Blue\u00a0Umbrella ")).toBe("The Blue Umbrella");
  });

  it("a Hindi title is one title, whether its letters were typed as one character or as two", () => {
    expect(ONE).not.toBe(TWO);
    expect(libraryWords(ONE)).toBe(libraryWords(TWO));
  });

  it("the school's sheet keeps a Hindi title the same way, so a photo or typing finds it", () => {
    const table = [["Accession No.", "Title"], ["1041", ONE]];
    const read = readRows(table, findHeadings(table)!, readColumns(table[0]!, null));
    expect(JSON.stringify(read)).toContain(TWO);
    expect(JSON.stringify(read)).not.toContain(ONE);
  });
});
