/**
 * The usual Classes of a private CBSE school, Nursery to Class XII: the list
 * the admin can add in one click and then rename, reorder or remove
 * (docs/school-architecture.md, part 5). It is a suggestion, never a rule: a
 * school that says "Balvatika 1" or "Pre-Nursery" types that instead.
 *
 * Each Class also carries its hidden level (class_levels.standard_level):
 * Class I is 1 and Class XII is 12, and the pre-primary Classes sit at zero and
 * below. Rahat uses the level only for the hidden split of part 14, and never
 * to work out a child's next Class (part 8).
 */

import type { ClassWord } from "@/lib/settings/registry";

/** How a school writes Class numbers: in Roman numerals or as numbers. */
export type Numerals = "roman" | "numbers";

/**
 * How a school writes its Classes and their Sections. The Class's name and
 * its short name (which starts every Section label) can differ: many schools
 * say "Class VIII" and write its Sections "8-B", as the architecture document
 * does.
 */
export type NumberStyle = "roman" | "numbers" | "roman_names_number_labels";

export const NUMBER_STYLES: readonly NumberStyle[] = ["roman_names_number_labels", "roman", "numbers"];

/** The numerals for a style's names and for its Section labels. */
export function styleNumerals(style: NumberStyle): { name: Numerals; label: Numerals } {
  switch (style) {
    case "roman":
      return { name: "roman", label: "roman" };
    case "numbers":
      return { name: "numbers", label: "numbers" };
    case "roman_names_number_labels":
      return { name: "roman", label: "numbers" };
  }
}

const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"] as const;

/** 1 to 12 written the school's way. */
export function classNumeral(n: number, numerals: Numerals): string {
  if (!Number.isInteger(n) || n < 1 || n > 12) throw new RangeError(`no Class numeral for ${n}`);
  return numerals === "roman" ? ROMAN[n - 1] : String(n);
}

/** The lowest and highest hidden levels the database accepts. */
export const LEVEL_RANGE = { min: -3, max: 12 } as const;

/** The pre-primary Classes of the usual list, with their levels. */
const PRE_PRIMARY: readonly { level: number; name: string }[] = [
  { level: -2, name: "Nursery" },
  { level: -1, name: "LKG" },
  { level: 0, name: "UKG" },
];

export type SuggestedClass = {
  name: string;
  shortName: string;
  standardLevel: number;
  /** 1 for the first Class, in the order a school runs them. */
  sortOrder: number;
};

/**
 * Nursery, LKG, UKG, then Class I to Class XII, written with the school's word
 * for Class ("Grade I", "Standard 1") and its way of writing numbers.
 */
export function usualClasses(word: ClassWord, style: NumberStyle): SuggestedClass[] {
  const numerals = styleNumerals(style);
  const pre = PRE_PRIMARY.map((p) => ({ name: p.name, shortName: p.name, standardLevel: p.level }));
  const numbered = Array.from({ length: 12 }, (_, i) => ({
    name: `${word} ${classNumeral(i + 1, numerals.name)}`,
    shortName: classNumeral(i + 1, numerals.label),
    standardLevel: i + 1,
  }));
  return [...pre, ...numbered].map((c, i) => ({ ...c, sortOrder: i + 1 }));
}

/**
 * Whether a school writes Class numbers in Roman numerals, judged from the
 * names of the Classes it already has that start with its word for Class
 * ("Class IV" says Roman, "Grade 4" says numbers). With none to go by, Roman,
 * like the usual list's first style.
 */
export function numeralsInUse(names: readonly string[], word: ClassWord): Numerals {
  for (const name of names) {
    const [first, number, ...rest] = name.trim().split(/\s+/);
    if (first !== word || !number || rest.length > 0) continue;
    if ((ROMAN as readonly string[]).includes(number)) return "roman";
    if (/^(?:[1-9]|1[0-2])$/.test(number)) return "numbers";
  }
  return "roman";
}

export type LevelOption = {
  /** The value stored in standard_level; null for "none of these". */
  level: number | null;
  label: string;
};

/**
 * The answers to "Which year of school is this?" when the admin adds or edits
 * a Class by hand. The years before Class I are counted back from it, which
 * works whatever the school calls its pre-primary Classes. Asked as an
 * explicit choice (issue #79) so a level is never left blank by accident;
 * "None of these" is a real answer.
 */
export function levelOptions(word: ClassWord, numerals: Numerals): LevelOption[] {
  const first = `${word} ${classNumeral(1, numerals)}`;
  return [
    { level: -3, label: `4 years before ${first}, such as Pre-Nursery or Playgroup` },
    { level: -2, label: `3 years before ${first}, such as Nursery` },
    { level: -1, label: `2 years before ${first}, such as LKG or KG I` },
    { level: 0, label: `The year before ${first}, such as UKG, KG II or Prep` },
    ...Array.from({ length: 12 }, (_, i) => ({
      level: i + 1,
      label: `${word} ${classNumeral(i + 1, numerals)}`,
    })),
    { level: null, label: "None of these" },
  ];
}
