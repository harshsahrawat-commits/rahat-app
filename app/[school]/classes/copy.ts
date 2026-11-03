/**
 * The words of Classes (app/[school]/classes; Harsh, 3 November 2026): the
 * principal's and the admin's place for every Class's live view. They name a
 * Class and a Section in the school's own words (lib/terms.ts; "The school's
 * words are the product's words"), so a school that says Grade sees Grades.
 * "Class teacher" stays as it is whatever the school calls a Class. Plain
 * apostrophes, sentence case, no exclamation marks, English only.
 */

import type { DayCounts } from "@/lib/attendance/register";
import type { Terms } from "@/lib/terms";

const children = (n: number) => (n === 1 ? "1 child" : `${n} children`);

export function classesWords(terms: Terms) {
  return {
    tabTitle: `${terms.Classes} — Rahat`,
    heading: terms.Classes,
    intro: `Every ${terms.Class} in the school, in order. Open one to see its ${terms.Sections} and how each is doing today.`,
    notForYou: "This page is for the principal and the school's admin.",
    notForYouHint: "A Class teacher finds their own class in Your Class.",
    noSession: `The school's current session isn't set yet, so there are no ${terms.Sections} to show. The admin sets it in School set-up.`,
    noClasses: `No ${terms.Classes} are set up yet. The admin adds them in School set-up.`,
    tile: (sections: number, placed: number) =>
      sections === 0 ? `No ${terms.Sections} this session` : `${sections === 1 ? `1 ${terms.Section}` : `${sections} ${terms.Sections}`} · ${children(placed)}`,

    // One Class's page.
    back: `← ${terms.Classes}`,
    classIntro: (name: string) => `Each ${terms.Section} of ${name}, as it stands today.`,
    noSections: (name: string) => `${name} has no ${terms.Sections} this session. The admin adds them in School set-up.`,
    classTeacher: (names: string[]) => `Class teacher: ${names.join(" and ")}`,
    noClassTeacher: "No Class teacher set",
    children,
    /** Today's register for a Section, in a few words. */
    today: (c: DayCounts, openToday: boolean) => {
      if (c.total === 0) return "No children are in this class today.";
      if (!openToday) return "No school today.";
      if (c.notMarked === c.total) return "Attendance not taken yet.";
      if (c.notMarked > 0) return `Attendance: ${c.total - c.notMarked} of ${c.total} marked.`;
      return [`${c.present} present`, `${c.absent} absent`, c.onLeave > 0 ? `${c.onLeave} on leave` : null].filter(Boolean).join(", ") + ".";
    },
    open: "Open",
  };
}

export type ClassesWords = ReturnType<typeof classesWords>;
