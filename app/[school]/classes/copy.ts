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
/** The attendance card's small line when there is nothing to count yet. */
const attendanceHint = "Who is present, absent or on leave";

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

    // One Section's page: a summary card for each part, each opening the whole of it (Harsh, 3 November 2026).
    sectionFacts: (classTeachers: string[], placed: number) =>
      [classTeachers.length > 0 ? `Class teacher: ${classTeachers.join(" and ")}` : "No Class teacher set", children(placed)].join(" · "),
    attendanceCard: "Today's attendance",
    attendanceLead: (c: DayCounts, openToday: boolean) => {
      if (c.total === 0) return "No children";
      if (!openToday) return "No school today";
      if (c.notMarked === c.total) return "Not taken yet";
      if (c.notMarked > 0) return `${c.total - c.notMarked} of ${c.total} marked`;
      return `${c.present} present`;
    },
    attendanceLine: (c: DayCounts, openToday: boolean, takenBy: string[]) => {
      if (c.total === 0 || !openToday) return attendanceHint;
      const parts = [
        c.absent > 0 ? `${c.absent} absent` : null,
        c.onLeave > 0 ? `${c.onLeave} on leave` : null,
        takenBy.length > 0 ? `taken by ${takenBy.join(" and ")}` : null,
      ].filter(Boolean);
      return parts.length > 0 ? parts.join(", ").replace(/^./, (x) => x.toUpperCase()) : attendanceHint;
    },
    reportCardsCard: "Report cards",
    reportCardsLead: (waiting: number, issued: number) =>
      waiting > 0 ? `${waiting} waiting for you` : issued > 0 ? `${issued} issued` : "None sent yet",
    reportCardsLine: (term: string | null, issued: number, sentBack: number, waiting: number) =>
      term === null
        ? "No term is set for this session yet"
        : [term, waiting > 0 && issued > 0 ? `${issued} issued` : null, sentBack > 0 ? `${sentBack} sent back` : null].filter(Boolean).join(" · "),
    resultsCard: "Results",
    resultsLead: (subjects: number, tests: number) =>
      tests === 0 ? "None published yet" : `${subjects === 1 ? "1 subject" : `${subjects} subjects`}, ${tests === 1 ? "1 test" : `${tests} tests`}`,
    resultsLine: (latest: { subject: string; test: string } | null) => (latest ? `Latest: ${latest.subject}, ${latest.test}` : "A test shows once its teacher publishes it"),
    childrenCard: "Children",
    childrenLead: (n: number) => (n === 0 ? "No children" : children(n)),
    childrenLine: "By roll number, each opening the child's page",

    // A Section's children, opened from its card.
    childrenTitle: (label: string) => `Children of ${label}`,
    childrenTab: (label: string) => `Children of ${label} — Rahat`,
    childrenIntro: (n: number) => `${children(n)}, by roll number. Each name opens the child's page.`,
    noChildren: "No children are in this class today.",
    roll: "Roll",
    name: "Name",
    todayCol: "Today",
    dash: "—",
    status: {
      present: "Present",
      absent: "Absent",
      approved_leave: "On leave",
      medical_leave: "On medical leave",
    } as Record<string, string>,
    notMarked: "Not marked",
    noSchool: "No school today",

    // A Section's attendance today, read-only, opened from its card. The
    // principal and the admin do not take attendance (the owner, 1 October
    // 2026), so they read the register here rather than in the register.
    attendanceTitle: (label: string) => `Attendance in ${label} today`,
    attendanceTab: (label: string) => `Attendance in ${label} — Rahat`,
    takenBy: (names: string[]) => `Taken by ${names.join(" and ")}.`,
    notTaken: "Not taken yet. The staff who take this class's attendance mark it in the register.",
    closedToday: `No school today for this ${terms.Class}, by the school calendar.`,
    groups: {
      absent: "Absent",
      onLeave: "On leave",
      notMarked: "Not marked yet",
      present: "Present",
    },
    medicalLeave: "medical leave",
  };
}

export type ClassesWords = ReturnType<typeof classesWords>;
