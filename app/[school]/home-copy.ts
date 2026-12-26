/**
 * The words of the staff home page (app/[school]/page.tsx). "Class" is the
 * everyday word a teacher uses for 8-B, as the owner wrote the heading ("Your
 * class: 8-B", now the name of the register's item in "Waiting for you",
 * lib/waiting/register-item.ts); "Class teacher" stays "Class teacher"
 * whatever the school calls a Class (docs/school-architecture.md, part 13,
 * open question 3). "Waiting for you" and "For your information" share their
 * words with the bell (lib/waiting/items.ts, BELL_COPY; lib/waiting/
 * information.ts, INFO_COPY; a new child's in lib/waiting/new-child-item.ts).
 * Plain apostrophes, sentence case, no exclamation marks.
 */

import { RECENT_COPY } from "@/lib/habits/copy";
import type { Terms } from "@/lib/terms";
import { YOUR_BUS_WORDS } from "@/lib/transport/your-bus-words";

export function homeCopy(t: Terms) {
  return {
    title: (name: string | null) => (name ? `Hello, ${name}` : "Hello"),
    another: {
      heading: `Another ${t.Section}`,
      hint: "The classes whose attendance you take today: your own class, one you were named for or said you'd take, and one whose first lesson today is yours while nobody has taken its attendance yet. Rahat records who took it.",
      label: "Class",
      choose: "Choose a class",
      /** The chooser's first group: the registers the person opened last (habits, lib/habits/copy.ts). */
      recent: RECENT_COPY.heading,
      open: "Open the register",
      none: `No ${t.Sections} are set up for this session yet.`,
    },
    /**
     * The principal's summary tiles (the owner's product rule: the principal
     * sees the whole school as tiles, never a crowded page). Today the
     * salaries count (lib/pay/tile.ts); the timetable's covers join it.
     */
    glance: { heading: "Your school at a glance" },
    /** Your responsibilities (the owner, 26 October 2026): what the person holds today, to check. */
    responsibilities: {
      heading: "Your responsibilities",
      classTeacherOf: (section: string) => `Class teacher of ${section}`,
      subjectTeacher: (subject: string) => `Subject teacher, ${subject}`,
      /** A place in a department (docs/departments.md); the Office reads as the school says it. */
      departmentMember: (department: string) => (department === "Office" ? "In the Office" : `${department} department`),
      departmentHead: (department: string) =>
        department === "Office" ? "Head of the Office" : `Head of the ${department} department`,
      /** A teacher put on a bus, for a day or longer: the line opens Your bus. */
      onBus: (job: "driver" | "marshal", bus: string) => `${YOUR_BUS_WORDS.job[job]} of ${bus}`,
      none: "Nothing is recorded for you yet.",
      /** Someone given "Issue report cards" outside Classes (#533): the way to them that stays. */
      reportCards: { before: "You issue report cards. ", link: "Report cards", after: "." },
      /** The admin is the one who updates it (#404): "School set-up" is the link. */
      checkAdmin: { before: "Something missing or wrong? Update it in ", link: "School set-up", after: "." },
    },
  };
}
