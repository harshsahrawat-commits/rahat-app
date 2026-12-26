import { describe, expect, it } from "vitest";
import { CLASS_WORDS, SECTION_WORDS } from "@/lib/settings/registry";
import { termsFor, type Terms } from "@/lib/terms";
import { choiceHeading, settingsCopy } from "./copy";

/**
 * The Settings page's words under every choice of the school's words: the
 * admin area's voice rules (see ../copy.test.ts), and the sentences the page
 * builds from the school's own names.
 */

const ALL_TERMS: Terms[] = CLASS_WORDS.flatMap((c) =>
  SECTION_WORDS.map((s) => termsFor({ termForClass: c, termForSection: s })),
);

const RENAMES = [
  { id: "1", from: "Class I", to: "Grade I" },
  { id: "2", from: "Class II", to: "Grade II" },
  { id: "12", from: "Class XII", to: "Grade XII" },
];

/** Every sentence the page can show for these words, functions called with sample values. */
function everyString(t: Terms): string[] {
  const c = settingsCopy(t);
  const next = termsFor({ termForClass: "Grade", termForSection: "Section" });
  return [
    c.title,
    c.intro,
    c.classWord.legend,
    c.classWord.preview(next),
    c.classWord.whereShown,
    c.classWord.renameLabel(RENAMES),
    c.classWord.renameLabel(RENAMES.slice(0, 2)),
    c.classWord.renameLabel(RENAMES.slice(0, 1)),
    c.classWord.keepNames(next, "Class VIII"),
    c.classWord.saved,
    c.classWord.savedRenamed(1, next),
    c.classWord.savedRenamed(12, next),
    c.classWord.errors.taken(RENAMES[0]),
    c.classWord.errors.tooLong(RENAMES[0]),
    c.sectionWord.legend,
    c.sectionWord.preview(next, "IV-A"),
    c.sectionWord.whereShown,
    c.passMark.heading,
    c.passMark.current(null),
    c.passMark.current(33),
    c.passMark.label,
    c.passMark.hint,
    c.passMark.note,
    c.passMark.remove,
    c.passMark.removeWhat(33),
    c.passMark.removed,
    ...Object.values(c.errors),
  ];
}

/** The school's own words are allowed wherever they appear; take them out before checking the rest. */
function withoutTerms(s: string, t: Terms): string {
  return [t.Classes, t.Class, t.Sections, t.Section].reduce((out, w) => out.split(w).join("·"), s);
}

describe("the Settings page's words", () => {
  it("keeps Rahat's calm voice: no exclamation marks, no emoji, plain apostrophes", () => {
    for (const t of ALL_TERMS) {
      for (const s of everyString(t)) {
        expect(s, s).not.toMatch(/!/);
        expect(s, s).not.toMatch(/\p{Extended_Pictographic}/u);
        expect(s, s).not.toMatch(/&rsquo;|&apos;|’/);
      }
    }
  });

  it("never names the hidden split or a table, and writes Class and Section with capitals", () => {
    for (const t of ALL_TERMS) {
      for (const s of everyString(t).map((x) => withoutTerms(x, t))) {
        expect(s, s).not.toMatch(/\b(division|primary|secondary|class_levels|school_settings|pass_mark_percent|term_for_\w+)\b/i);
        expect(s, s).not.toMatch(/\bsections?\b/);
        expect(s, s).not.toMatch(/(?<!co-)\bclass(es)?\b/);
      }
    }
  });

  it("uses the school's word for Class in its examples", () => {
    const grade = settingsCopy(termsFor({ termForClass: "Grade", termForSection: "Division" }));
    expect(grade.classWord.legend).toBe("What your school calls each year of school, such as Grade VIII");
    expect(grade.sectionWord.legend).toBe("What your school calls each group of a Grade, such as the B in IV-B");
  });

  it("previews how School set-up will read with the new word", () => {
    const c = settingsCopy(termsFor({ termForClass: "Class", termForSection: "Section" }));
    expect(c.classWord.preview(termsFor({ termForClass: "Grade", termForSection: "Section" }))).toBe(
      'School set-up will say "Grades and Sections" and "Add a Grade". "Class teacher" keeps its name.',
    );
    expect(c.sectionWord.preview(termsFor({ termForClass: "Class", termForSection: "Division" }), "8-B")).toBe(
      'School set-up will say "Classes and Divisions". Labels such as 8-B stay as they are.',
    );
  });

  it("names the first and last Class to be renamed, and says one or two plainly", () => {
    const c = settingsCopy(termsFor({ termForClass: "Class", termForSection: "Section" }));
    expect(c.classWord.renameLabel(RENAMES)).toBe(
      "Also rename 3 Classes, from Class I … Class XII to Grade I … Grade XII",
    );
    expect(c.classWord.renameLabel(RENAMES.slice(0, 2))).toBe(
      "Also rename 2 Classes, from Class I and Class II to Grade I and Grade II",
    );
    expect(c.classWord.renameLabel(RENAMES.slice(0, 1))).toBe("Also rename Class I to Grade I");
  });

  it("builds each card's heading from the words the registry offers", () => {
    expect(choiceHeading(CLASS_WORDS)).toBe("Class, Grade or Standard");
    expect(choiceHeading(SECTION_WORDS)).toBe("Section or Division");
    expect(choiceHeading(["Class"])).toBe("Class");
  });

  it("Private visits says what the family is told, with no age chosen and with one, who still reads a private visit, and that a child sent home is always told of", () => {
    const w = settingsCopy(termsFor({ termForClass: "Class", termForSection: "Section" })).privateVisits;
    expect(w.current(null)).toBe("Not allowed. Families are told of every visit.");
    expect(w.current(13)).toBe("Allowed from 13 years");
    expect(w.note).toMatch(/If the child is sent home from a private visit, the family is still told that, without the reason\./);
    expect(w.note).toMatch(/The staff who can read the child's health still read it on the child's page\./);
    expect(w.note).toMatch(/no date of birth in Rahat counts as younger/);
  });

  it("says plainly where the pass mark is used, and names no screen the admin cannot open", () => {
    const note = settingsCopy(termsFor({ termForClass: "Class", termForSection: "Section" })).passMark.note;
    // Classes and a Section's page in it are the principal's and the admin's (seesClasses).
    expect(note).toBe(`The principal and you see it as the pass line on each Section's "How it is doing" page in Classes. While none is set, no pass line is shown.`);
    expect(note).toMatch(/no pass line/);
    // The analysis page and remark drafts left with the old class pages in
    // step 5a (#284); the note no longer describes them.
    expect(note).not.toMatch(/analysis page|remark draft|40%|33%/);
  });
});
