// The Rahat team's words for reading a school's list again (Harsh's rule of
// 8 December 2026: buttons, menu options and labels are one or two words, and
// what they need to explain goes in a line beside or under them). The forms
// are read from their source, because vitest in this repository has no DOM.

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { READ_COPY } from "./reading-copy";

const source = (file: string) => readFileSync(new URL(`./sources/[source]/${file}`, import.meta.url), "utf8");

describe("words Rahat could not read as a Class, on Read again", () => {
  it("are answered Own Class, Class & Section or No Class, and the line above says what each means", () => {
    const w = READ_COPY.lists;
    expect([w.answers.named, w.answers.withSection, w.answers.none]).toEqual(["Own Class", "Class & Section", "No Class"]);
    expect(w.classesLead).toContain("Own Class is a Class the school names itself, such as Nursery Blue");
    expect(w.classesLead).toContain("Class & Section is for words that hold both, such as VIII-B");
    expect(w.classesLead).toContain("No Class is for a remark or a page's number");
    expect(READ_COPY.ask.errors.classAnswers).toContain("Own Class takes a short name");
    expect(READ_COPY.ask.errors.classAnswers).toContain("Class & Section takes the Class's words");
  });

  it("place an Own Class by its Level, with the hint that it comes before Class I, or Not placed", () => {
    expect(READ_COPY.lists.level).toBe("Level");
    expect(READ_COPY.lists.levelHint).toBe("Where it comes before Class I.");
    expect(READ_COPY.lists.levels.none).toBe("Not placed");
    expect(source("ListAnswers.tsx")).toMatch(/label=\{words\.level\} hint=\{words\.levelHint\}/);
  });
});

describe("Read again while Rahat reads", () => {
  it.each(["ListAnswers.tsx", "SalaryColumns.tsx"])("%s: the button reads Reading…, and a line beside it says this can take a minute or two", (file) => {
    expect(READ_COPY.ask.busy).toBe("Reading…");
    expect(READ_COPY.ask.reading).toBe("Reading… this can take a minute or two.");
    const src = source(file);
    expect(src).toMatch(/\{pending \? (ask|READ_COPY\.ask)\.busy : words\.submit\}/);
    expect(src).toMatch(/\{pending \? \(\s*<p role="status"[^>]*>\s*\{(ask|READ_COPY\.ask)\.reading\}/);
  });
});
