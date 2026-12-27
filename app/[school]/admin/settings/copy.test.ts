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

describe("Parent-teacher meetings on Settings (audit F-286)", () => {
  const words = settingsCopy(termsFor({ termForClass: "Class", termForSection: "Section" })).ptmTimes;

  // The second sentence of each line was added for part 67's finding on #1891 (26 Dec 2026): a roll number whose
  // turn falls after midnight gets no time, so Settings says where the times stop.
  it("Mrs Rao (admin) reads her school's times as the first two slots: 9 am for roll numbers 1 to 15, then 10 am for 16 to 30, and up to which roll number they reach", () => {
    expect(words.current({ from: "09:00", per_slot: 15, minutes: 60 })).toBe(
      "9 am to 10 am (roll numbers 1 to 15), then 10 am to 11 am (roll numbers 16 to 30), and so on. The times reach roll number 210 before midnight; a later roll number gets no time.",
    );
  });

  it("A school with no times reads that families aren't given a time", () => {
    expect(words.current(null)).toBe("No times by roll number: families aren't given a time.");
  });

  it("A first slot whose next one would run past midnight shows the first alone, and that the times reach roll number 10", () => {
    expect(words.current({ from: "22:00", per_slot: 10, minutes: 90 })).toBe(
      "10 pm to 11:30 pm (roll numbers 1 to 10). The times reach roll number 10 before midnight; a later roll number gets no time.",
    );
  });

  it("Times that reach every roll number a school can type say nothing about midnight", () => {
    expect(words.current({ from: "00:00", per_slot: 100, minutes: 5 })).toBe(
      "12 am to 12:05 am (roll numbers 1 to 100), then 12:05 am to 12:10 am (roll numbers 101 to 200), and so on.",
    );
  });

  it("The note gives 15 a slot as an example, not as the school's own times, and says a slot after midnight gets no time", () => {
    expect(words.note).toMatch(/^With 15 roll numbers a slot, /);
    expect(words.note).toMatch(/after midnight/);
  });
});
