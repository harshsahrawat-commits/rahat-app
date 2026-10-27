/**
 * The words of the staff home page (app/[school]/page.tsx). "Class" is the
 * everyday word a teacher uses for 8-B, as the owner wrote the heading ("Your
 * class: 8-B", now the name of the register's item in "Waiting for you",
 * lib/waiting/register-item.ts); "Class teacher" stays "Class teacher"
 * whatever the school calls a Class (docs/school-architecture.md, part 13,
 * open question 3). "Waiting for you" shares its words with the bell
 * (lib/waiting/items.ts, BELL_COPY). Plain apostrophes, sentence case, no
 * exclamation marks.
 */

import type { Terms } from "@/lib/terms";

export function homeCopy(t: Terms) {
  return {
    title: (name: string | null) => (name ? `Hello, ${name}` : "Hello"),
    another: {
      heading: "Take attendance for another class",
      hint: "When a class's teacher is away, any teacher can take its attendance, such as the teacher who has the class in the first period. Rahat records who took it.",
      label: "Class",
      choose: "Choose a class",
      open: "Open the register",
      none: `No ${t.Sections} are set up for this session yet.`,
    },
    /** New in your classes (docs/admissions.md, step 12): children who joined in the last 30 days. */
    newHeading: "New in your classes",
    newIntro: "Children who joined the school, or moved into your class, in the last 30 days. Help them settle in, and catch up with what the class has already done.",
    joined: (date: string) => `Joined ${date}`,
    moved: (from: string, date: string) => (from ? `Moved from ${from} on ${date}` : `Moved here on ${date}`),
    midSession: "joined mid-session",
    yourClassTag: "your class",
    /** Your responsibilities (the owner, 26 October 2026): what the person holds today, to check. */
    responsibilities: {
      heading: "Your responsibilities",
      classTeacherOf: (section: string) => `Class teacher of ${section}`,
      subjectTeacher: (subject: string) => `Subject teacher, ${subject}`,
      none: "Nothing is recorded for you yet.",
      check: "Something missing or wrong? Ask the admin to update it in School set-up.",
    },
  };
}
