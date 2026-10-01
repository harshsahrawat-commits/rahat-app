/**
 * The words of the staff home page (app/[school]/page.tsx). Every word for a
 * Section comes from the school's terms (lib/terms.ts); "Class teacher" stays
 * "Class teacher" whatever the school calls a Class
 * (docs/school-architecture.md, part 13, open question 3). Plain
 * apostrophes, sentence case, no exclamation marks.
 */

import type { Terms } from "@/lib/terms";

export function homeCopy(t: Terms) {
  return {
    title: (name: string | null) => (name ? `Hello, ${name}` : "Hello"),
    classTeacherHeading: "Class teacher",
    classTeacherOf: (section: string) => `Class teacher of ${section}`,
    coClassTeacherOf: (section: string) => `Co-class teacher of ${section}`,
    teachHeading: "What you teach",
    /** "Mathematics for 8-B", or "Mathematics for 9-A and 9-B" */
    wholeGroup: (subject: string, sections: readonly string[]) =>
      sections.length === 0 ? subject : `${subject} for ${andList(sections)}`,
    /** "Physics practical, batch 2 (Physics)" */
    customGroup: (name: string, subject: string) => (subject && subject !== name ? `${name} (${subject})` : name),
    nothingYet:
      `Nothing is assigned to you today. The admin chooses who teaches each subject, and who is Class teacher of each ${t.Section}, in School set-up.`,
  };
}

function andList(items: readonly string[]): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}
