/**
 * The words of the staff home page (app/[school]/page.tsx). "Class" is the
 * everyday word a teacher uses for 8-B, as the owner wrote the heading ("Your
 * class: 8-B"); "Class teacher" stays "Class teacher" whatever the school
 * calls a Class (docs/school-architecture.md, part 13, open question 3).
 * Plain apostrophes, sentence case, no exclamation marks.
 */

import type { Terms } from "@/lib/terms";

export function homeCopy(t: Terms) {
  return {
    title: (name: string | null) => (name ? `Hello, ${name}` : "Hello"),
    yourClass: (section: string) => `Your class: ${section}`,
    /** Today's register of the teacher's own class, in one line. */
    today: (marked: number, children: number) =>
      children === 0
        ? "No children are placed in this class today."
        : marked === 0
          ? "Today's attendance: not taken yet"
          : marked >= children
            ? `Today's attendance: all ${children} marked`
            : `Today's attendance: ${marked} of ${children} marked`,
    takeAttendance: "Take attendance",
    takeAttendanceFor: (section: string) => `Take attendance for ${section}`,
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
