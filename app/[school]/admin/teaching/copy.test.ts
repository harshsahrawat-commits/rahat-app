import { describe, expect, it } from "vitest";
import { CLASS_WORDS, SECTION_WORDS } from "@/lib/settings/registry";
import { DEFAULT_TERMS, termsFor } from "@/lib/terms";
import { FIELD_LIMITS } from "@/lib/text-input";
import { teachingCopy } from "./copy";

/**
 * The "Who teaches what" page's words, under every choice of the school's
 * words for Class and Section: Rahat's calm voice, the school's terms with
 * their capitals, and never an internal name.
 */

/** Every string the page can show, with sample values for the ones built from data. */
function allCopy(copy: ReturnType<typeof teachingCopy>): string[] {
  const out: string[] = [];
  const walk = (v: unknown) => {
    if (typeof v === "string") out.push(v);
    else if (v && typeof v === "object") Object.values(v).forEach(walk);
  };
  walk(copy);
  const w = copy.whole;
  const g = copy.groups;
  const t = copy.teachers;
  out.push(
    w.listLabel("2026-27"),
    w.noSubjects("2026-27"),
    w.noSections("Class IV"),
    w.groupLabel("Mathematics", "8-B"),
    g.made("Sanskrit for Class IX"),
    g.listLabel("2026-27"),
    g.from(["9-A", "9-B", "9-C"]),
    g.addSectionAria("Sanskrit for Class IX"),
    g.sectionAdded("9-D", "Sanskrit for Class IX"),
    g.closeAria("Sanskrit for Class IX"),
    g.closeQuestion("Sanskrit for Class IX"),
    g.closed("Sanskrit for Class IX"),
    g.closedOn("30 September 2026"),
    g.earlier(2),
    t.since("1 April 2026"),
    t.until("1 April 2026", "31 October 2026"),
    t.between("1 April 2026", "30 September 2026"),
    t.assignAria("Mathematics for 8-B"),
    t.assignHeading("Mathematics for 8-B"),
    t.assigned("Asha Verma", "Mathematics for 8-B"),
    t.endAria("Asha Verma", "Mathematics for 8-B"),
    t.ended("Asha Verma", "30 September 2026"),
    t.ends("Asha Verma", "31 October 2026"),
    t.earlier(3),
  );
  return out;
}

const EVERY_TERMS = CLASS_WORDS.flatMap((termForClass) =>
  SECTION_WORDS.map((termForSection) => termsFor({ termForClass, termForSection })),
);

describe("the Who teaches what page's words", () => {
  for (const terms of EVERY_TERMS) {
    const strings = allCopy(teachingCopy(terms));
    const label = `${terms.Class} and ${terms.Section}`;

    it(`keeps Rahat's calm voice (${label})`, () => {
      for (const s of strings) {
        expect(s, s).not.toMatch(/!/);
        expect(s, s).not.toMatch(/\p{Extended_Pictographic}/u);
        expect(s, s).not.toMatch(/&rsquo;|&apos;|’/);
        expect(s, s).not.toMatch(/\berror:/i);
        expect(s, s).not.toMatch(/—/);
      }
    });

    it(`never shows an internal name or the hidden split (${label})`, () => {
      for (const s of strings) {
        const withoutTerm = terms.Section === "Division" ? s.replace(/\bDivisions?\b/g, "") : s;
        expect(withoutTerm, s).not.toMatch(/\b(division|primary|secondary)\b/i);
        expect(s, s).not.toMatch(/teaching_groups|teaching_assignments|class_subjects|whole_section|by_choice|closed_on|valid_from|valid_to|section_id/);
      }
    });

    it(`writes the school's words for Class and Section with capitals (${label})`, () => {
      for (const s of strings) {
        expect(s, s).not.toMatch(/\bsections?\b/);
        expect(s, s).not.toMatch(/(?<!co-)\bclass(es)?\b/);
      }
    });

    it(`uses the school's own words for a Class and a Section (${label})`, () => {
      const copy = teachingCopy(terms);
      expect(copy.whole.heading).toBe(`Subjects taught to the whole ${terms.Section}`);
      expect(copy.groups.fields.sections).toContain(terms.Sections);
      expect(copy.groups.fields.nameHint).toContain(`${terms.Class} IX`);
    });
  }
});

describe("what the page pins", () => {
  const copy = teachingCopy(DEFAULT_TERMS);

  it("is titled Who teaches what", () => {
    expect(copy.title).toBe("Who teaches what");
  });

  it("labels a whole-Section group from its subject and Section, as the architecture document does", () => {
    expect(copy.whole.groupLabel("Mathematics", "8-B")).toBe("Mathematics for 8-B");
  });

  it("says a closed group is kept, not deleted, and that whoever was due to join it later is taken off it (#1065)", () => {
    // Since #1064 and #1065 a closing takes off a child or teacher due to join after it, so "Nothing is deleted" was untrue.
    expect(copy.groups.closeQuestion("Old batch")).toMatch(/kept under Earlier, with its records/);
    expect(copy.groups.closeQuestion("Old batch")).toMatch(/due to join it later are taken off it/);
  });

  it("states the same limit the field enforces", () => {
    expect(copy.errors.nameTooLong).toContain(String(FIELD_LIMITS.groupName));
  });

  it("answers a refused read with try again, never with 'no longer there' (#142)", () => {
    for (const s of Object.values(copy.errors)) expect(typeof s === "function" ? s("31 March 2027") : s).not.toMatch(/doesn't exist/);
  });
});
