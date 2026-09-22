/**
 * The school's own words for Class and Section (docs/school-architecture.md,
 * principle 9: "The school's words are the product's words"). A school that
 * says Grade sees Grade; one that says Division sees Division. Every piece of
 * copy that names a Class or a Section takes its words from here, never from a
 * literal, so the admin's choice on the Settings page reaches every screen.
 *
 * The words keep their capital letters everywhere, as the school's terms
 * (part 1). "Class teacher" and "co-class teacher" stay as they are whatever
 * the school calls a Class (part 13, open question 3), so they are not here.
 */

import { DEFAULT_SETTINGS, type ClassWord, type SectionWord } from "@/lib/settings/registry";

export type Terms = {
  /** "Class", "Grade" or "Standard". */
  Class: string;
  /** "Classes", "Grades" or "Standards". */
  Classes: string;
  /** "Section" or "Division". */
  Section: string;
  /** "Sections" or "Divisions". */
  Sections: string;
};

const PLURALS: Record<ClassWord | SectionWord, string> = {
  Class: "Classes",
  Grade: "Grades",
  Standard: "Standards",
  Section: "Sections",
  Division: "Divisions",
};

/** The words for a school's settings. */
export function termsFor(settings: { termForClass: ClassWord; termForSection: SectionWord }): Terms {
  return {
    Class: settings.termForClass,
    Classes: PLURALS[settings.termForClass],
    Section: settings.termForSection,
    Sections: PLURALS[settings.termForSection],
  };
}

/** Rahat's own words, for a school that has not chosen others. */
export const DEFAULT_TERMS: Terms = termsFor(DEFAULT_SETTINGS);
