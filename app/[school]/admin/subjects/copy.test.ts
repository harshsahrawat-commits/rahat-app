import { describe, expect, it } from "vitest";
import { termsFor } from "@/lib/terms";
import { CLASS_WORDS, SECTION_WORDS } from "@/lib/settings/registry";
import { andList, subjectsCopy } from "./copy";

/**
 * The Subjects pages' words, under every choice of the school's words for
 * Class and Section: Rahat's calm voice, the school's terms with their
 * capitals, and never an internal name.
 */

/** Every string the pages can show, with sample values for the ones built from data. */
function allCopy(copy: ReturnType<typeof subjectsCopy>): string[] {
  const out: string[] = [];
  const walk = (v: unknown) => {
    if (typeof v === "string") out.push(v);
    else if (v && typeof v === "object") Object.values(v).forEach(walk);
  };
  walk(copy);
  const l = copy.list;
  const c = copy.classPage;
  const e = copy.errors;
  out.push(
    l.addResult({ added: ["English"], alreadyListed: ["Hindi"], noLongerOffered: ["Sanskrit", "French"] }),
    l.shortName("EVS"),
    l.taughtIn(0, "2026-27"),
    l.taughtIn(1, "2026-27"),
    l.taughtIn(3, "2026-27"),
    l.editAria("Hindi"),
    l.editHeading("Hindi"),
    l.removeAria("Hindi"),
    l.removeQuestion("Hindi"),
    l.removed("Hindi"),
    l.archiveAria("Hindi"),
    l.archiveQuestion("Hindi"),
    l.archived("Hindi"),
    l.stillTaught([
      { count: 1, session: "2026-27" },
      { count: 2, session: "2027-28" },
    ]),
    l.archivedToggle(2),
    l.restoreAria("Hindi"),
    l.restored("Hindi"),
    copy.taught.listLabel("2026-27"),
    copy.taught.whole(["English", "Hindi"]),
    copy.taught.choice("Second language", ["Hindi", "Sanskrit"]),
    c.title("Class IV"),
    c.formLabel("Class IV", "2026-27"),
    c.archivedLegend("Hindi"),
    c.copyTo.hint("Class IV"),
    c.copyTo.buttonAria([]),
    c.copyTo.buttonAria(["Class V"]),
    c.copyTo.buttonAria(["Class V", "Class VI"]),
    c.copyTo.question(["Class V", "Class VI"], "2026-27"),
    c.copyTo.done(["Class V"]),
    c.startFrom.question("Class IV", "Class III", "2026-27"),
    c.startFrom.done("Class III"),
    e.listNameTooLong("x".repeat(70)),
    e.duplicate("Hindi"),
    e.duplicateArchived("Hindi"),
    e.removeTaught("Hindi"),
    e.archiveTaught("Hindi", ["2026-27"]),
    e.notOffered("Hindi"),
  );
  return out;
}

const EVERY_TERMS = CLASS_WORDS.flatMap((termForClass) =>
  SECTION_WORDS.map((termForSection) => termsFor({ termForClass, termForSection })),
);

describe("the Subjects pages' words", () => {
  for (const terms of EVERY_TERMS) {
    const strings = allCopy(subjectsCopy(terms));
    const label = `${terms.Class} and ${terms.Section}`;

    it(`keeps Rahat's calm voice (${label})`, () => {
      for (const s of strings) {
        expect(s, s).not.toMatch(/!/);
        expect(s, s).not.toMatch(/\p{Extended_Pictographic}/u);
        expect(s, s).not.toMatch(/&rsquo;|&apos;|’/);
        expect(s, s).not.toMatch(/\berror:/i);
      }
    });

    it(`never shows an internal name or the hidden split (${label})`, () => {
      for (const s of strings) {
        // "Division" may appear only as the school's own word for Section.
        const withoutTerm = terms.Section === "Division" ? s.replace(/\bDivisions?\b/g, "") : s;
        expect(withoutTerm, s).not.toMatch(/\b(division|primary|secondary)\b/i);
        expect(s, s).not.toMatch(/class_levels|class_subjects|taught_to|by_choice|whole_section|choice_block|short_name|sort_order|archived_at/);
      }
    });

    it(`writes the school's words for Class and Section with capitals (${label})`, () => {
      for (const s of strings) {
        expect(s, s).not.toMatch(/\bsections?\b/);
        expect(s, s).not.toMatch(/(?<!co-)\bclass(es)?\b/);
      }
    });

    it(`uses the school's own word (${label})`, () => {
      const copy = subjectsCopy(terms);
      expect(copy.taught.heading).toBe(`Subjects taught in each ${terms.Class}`);
      expect(copy.classPage.options.whole).toBe(`To the whole ${terms.Section}`);
    });
  }
});

describe("the sentences built from data", () => {
  const copy = subjectsCopy(termsFor({ termForClass: "Class", termForSection: "Section" }));

  it("joins a list as an Indian school writes it, without a comma before 'and'", () => {
    expect(andList([])).toBe("");
    expect(andList(["Hindi"])).toBe("Hindi");
    expect(andList(["Hindi", "Sanskrit"])).toBe("Hindi and Sanskrit");
    expect(andList(["Class II", "Class III", "Class IV", "Class V"])).toBe("Class II, Class III, Class IV and Class V");
  });

  it("reports what was added and what was already there", () => {
    expect(copy.list.addResult({ added: ["A", "B", "C", "D", "E"], alreadyListed: ["Hindi"], noLongerOffered: [] })).toBe(
      "Added 5. Already on your list: Hindi.",
    );
    expect(copy.list.addResult({ added: ["English"], alreadyListed: [], noLongerOffered: [] })).toBe("Added English.");
    expect(copy.list.addResult({ added: [], alreadyListed: [], noLongerOffered: ["Sanskrit"] })).toBe(
      "Sanskrit is under Not offered. Offer it again from there.",
    );
  });

  it("counts Classes in the singular and the plural", () => {
    expect(copy.list.taughtIn(1, "2026-27")).toBe("Taught in 1 Class in 2026-27");
    expect(copy.list.taughtIn(3, "2026-27")).toBe("Taught in 3 Classes in 2026-27");
    expect(copy.list.taughtIn(0, "2026-27")).toBe("Not taught in any Class in 2026-27");
  });

  it("says exactly which Classes a copy replaces", () => {
    expect(copy.classPage.copyTo.question(["Class II", "Class III", "Class IV", "Class V"], "2026-27")).toBe(
      "This replaces the subjects set for Class II, Class III, Class IV and Class V in 2026-27.",
    );
    expect(copy.classPage.copyTo.buttonAria(["Class II", "Class III", "Class IV", "Class V"])).toBe("Copy to 4 Classes");
    expect(copy.classPage.copyTo.button).toBe("Copy");
    expect(copy.classPage.startFrom.question("Class IV", "Class III", "2026-27")).toBe(
      "This replaces the subjects set for Class IV in 2026-27 with those of Class III.",
    );
  });
});
