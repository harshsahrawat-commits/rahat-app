/**
 * The words of Classes (app/[school]/classes; Harsh, 3 November 2026): the
 * principal's and the admin's place for every Class's live view. They name a
 * Class and a Section in the school's own words (lib/terms.ts; "The school's
 * words are the product's words"), so a school that says Grade sees Grades.
 * "Class teacher" stays as it is whatever the school calls a Class. Plain
 * apostrophes, sentence case, no exclamation marks, English only.
 */

import type { DayCounts } from "@/lib/attendance/register";
import { peopleCount } from "@/lib/notices/compose";
import { dayInWords, rangeInWords } from "@/lib/school/dates";
import type { Terms } from "@/lib/terms";

const children = (n: number) => (n === 1 ? "1 child" : `${n} children`);
/** The attendance card's small line when there is nothing to count yet. */
const attendanceHint = "Who is present, absent or on leave";
const days = (n: number) => (n === 1 ? "1 day" : `${n} days`);
const subjects = (n: number) => (n === 1 ? "1 subject" : `${n} subjects`);
/** A term as the attendance card and page name it. */
type TermWords = { name: string; startsOn: string; endsOn: string };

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
    termCard: "Attendance this term",
    termLead: (term: TermWords | null, percent: number | null) =>
      term === null ? "No term yet" : percent === null ? "Not taken yet" : `${percent}% present`,
    termLine: (term: TermWords | null, next: TermWords | null, taken: number, today: string) => {
      if (term === null) return next ? `${next.name} starts on ${dayInWords(next.startsOn) ?? next.startsOn}` : "No terms are set for this session yet";
      return `${term.name}${term.endsOn >= today ? " so far" : ""} · register taken on ${days(taken)}`;
    },
    teachersCard: "Teachers",
    teachersLead: (n: number) => (n === 0 ? "None set yet" : n === 1 ? "1 teacher" : `${n} teachers`),
    teachersLine: (n: number, without: number) =>
      n === 0 ? "The admin sets who teaches what in School set-up" : without > 0 ? `${subjects(n)} · ${without} without a teacher` : `${subjects(n)}, each with a teacher`,
    noticesCard: "Notices to families",
    noticesLead: (n: number) => (n === 0 ? "None this month" : `${n} this month`),
    noticesLine: (latest: string | null) => (latest ? `Latest: ${latest}` : "What its families were told, newest first"),
    comingUpCard: "Coming up",
    comingUpLead: (first: { name: string } | null) => (first ? first.name : "Nothing in 30 days"),
    comingUpLine: (first: { datesInWords: string } | null, more: number) =>
      first === null ? "From the school calendar" : more > 0 ? `${first.datesInWords} · ${more} more in 30 days` : first.datesInWords,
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
    // Said under "Attendance not taken yet.", so it gives the reason only.
    notTaken: "The staff who take this class's attendance mark it in the register.",
    closedToday: `No school today for this ${terms.Class}, by the school calendar.`,
    groups: {
      absent: "Absent",
      onLeave: "On leave",
      notMarked: "Not marked yet",
      present: "Present",
    },
    medicalLeave: "medical leave",

    // A Section's attendance this term, opened from its card.
    termTitle: (label: string, term: string | null) => (term ? `Attendance in ${label}, ${term}` : `Attendance in ${label} this term`),
    termTab: (label: string) => `Attendance this term in ${label} — Rahat`,
    termDates: (term: TermWords, until: string) =>
      `${term.name}: ${rangeInWords(term.startsOn, until)}${term.endsOn > until ? ", so far" : ""}.`,
    termSummary: (percent: number | null, taken: number) =>
      percent === null ? "The register has nothing for this term yet." : `${percent}% present, over the ${days(taken)} the register was taken.`,
    termNone: (next: TermWords | null) =>
      next ? `${next.name} starts on ${dayInWords(next.startsOn) ?? next.startsOn}. Attendance shows here from then.` : "No terms are set for this session yet. The admin sets them in School set-up.",
    termChoose: "Term",
    orderLabel: "Order",
    byRoll: "By roll number",
    lowestFirst: "Lowest attendance first",
    termCols: { roll: "Roll", name: "Name", present: "Present", absent: "Absent", leave: "On leave", days: "Days marked", percent: "Attendance" },
    termHint: "A day on leave counts as a day not present, as on the report card. Each name opens the child's page.",

    // Who teaches a Section, opened from its card.
    teachersTitle: (label: string) => `Teachers of ${label}`,
    teachersTab: (label: string) => `Teachers of ${label} — Rahat`,
    coClassTeacher: (names: string[]) => `Co-class teacher: ${names.join(" and ")}`,
    subjectCol: "Subject",
    taughtByCol: "Taught by",
    noTeacher: "No teacher yet",
    noSubjects: `No subjects are set for this ${terms.Section} yet. The admin sets who teaches what in School set-up.`,
    teachersHint: "Who teaches each subject today. The admin changes this in School set-up.",
    changeTeaching: "Who teaches what, in School set-up",

    // The notices a Section's families were sent, opened from its card. The
    // principal and the admin read them; only their sender withdraws one.
    noticesTitle: (label: string) => `Notices to ${label}'s families`,
    noticesTab: (label: string) => `Notices to ${label}'s families — Rahat`,
    noticesIntro: (label: string) =>
      `Every notice that reached the families of the children in ${label} this session, whoever sent it, newest first. Each opens the notice and how it's going.`,
    noticesNone: (label: string) => `No notice has reached ${label}'s families this session.`,
    noticesNoneHint: "The notices teachers, the principal and the office send to these families show here.",
    noticeFrom: (sender: string, to: string, when: string) => `From ${sender}, to ${to} · ${when}`,
    noticeReach: (families: number, label: string) => `Reached ${peopleCount(families, true)} in ${label}`,
    noticeDone: (done: number, families: number, due: string) => `${done} of ${families} done · deadline ${due}`,
    urgent: "Urgent",

    // What is coming up for a Section's Class, opened from its card.
    comingUpTitle: (label: string) => `Coming up for ${label}`,
    comingUpTab: (label: string) => `Coming up for ${label} — Rahat`,
    comingUpHint: (className: string) => `The next 30 days in the school calendar, for ${className} or the whole school.`,
    comingUpNone: "Nothing in the next 30 days.",
    wholeCalendar: "The whole school calendar",
  };
}

export type ClassesWords = ReturnType<typeof classesWords>;
