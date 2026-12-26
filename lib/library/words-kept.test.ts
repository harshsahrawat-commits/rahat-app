import { describe, expect, it } from "vitest";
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
});
