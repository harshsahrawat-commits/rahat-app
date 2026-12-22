/**
 * The words of Classes (app/[school]/classes; Harsh, 3 November 2026): the
 * principal's and the admin's place for every Class's live view. They name a
 * Class and a Section in the school's own words (lib/terms.ts; "The school's
 * words are the product's words"), so a school that says Grade sees Grades.
 * "Class teacher" stays as it is whatever the school calls a Class. Plain
 * apostrophes, sentence case, no exclamation marks, English only.
 */

import type { DayCounts } from "@/lib/attendance/register";
import { shownPercent } from "@/lib/attendance-rules/count";
import { peopleCount } from "@/lib/notices/compose";
import { dayInWords, rangeInWords } from "@/lib/school/dates";
import type { Terms } from "@/lib/terms";

const children = (n: number) => (n === 1 ? "1 child" : `${n} children`);
/** The attendance card's small line when there is nothing to count yet. */
const attendanceHint = "Who is present, absent or on leave";
const days = (n: number) => (n === 1 ? "1 day" : `${n} days`);
const subjects = (n: number) => (n === 1 ? "1 subject" : `${n} subjects`);
const tests = (n: number) => (n === 1 ? "1 test" : `${n} tests`);
const isAre = (n: number) => (n === 1 ? "is" : "are");
const remarks = (n: number) => (n === 1 ? "1 remark" : `${n} remarks`);
/** A list in words: "a", "a and b", "a, b and c". */
const listInWords = (xs: readonly string[]) => (xs.length < 2 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);
/** A term as the attendance card and page name it. */
type TermWords = { name: string; startsOn: string; endsOn: string };

export function classesWords(terms: Terms) {
  return {
    tabTitle: `${terms.Classes} — Rahat`,
    heading: terms.Classes,
    intro: `Every ${terms.Class} in the school, in order. Open one to see its ${terms.Sections} and how each is doing today.`,
    notForYou: "This page is for the principal and the school's admin.",
    notForYouHint: "A Class teacher finds their own class in Your Class.",
    /** A Section's read-only attendance page, which the office also opens by a link (F-035). */
    attendanceNotForYou: "This page is for the principal, the school's admin and the office.",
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

    // How a Class's Sections compare (Harsh, 27 November 2026, proposal 3):
    // every subject, every test and attendance side by side, each number
    // opening the Section's own page, then the children below the pass mark.
    compareHeading: (name: string) => `How ${name}'s ${terms.Sections} compare`,
    compareIntro: `From the marks teachers have published and from the registers. Each mark is counted as on the ${terms.Section}'s own pages and opens them; attendance opens the ${terms.Section}'s page for a term, when one is chosen.`,
    compareTable: (name: string) => `${name}'s ${terms.Sections} side by side`,
    attendanceRow: (term: string | null) => (term ? `Attendance, ${term}` : "Attendance, this session"),
    attendanceCell: (percent: number | null) => (percent === null ? "Not taken yet" : `${shownPercent(percent)} present`),
    // No reason given: the admin may have taken attendance away from this person for one Section of their own Class.
    attendanceNotYours: "You don't read its register",
    attendanceNotYoursLine: (label: string) => `Those who take or see ${label}'s register do`,
    attendanceDays: (n: number) => (n === 0 ? "" : `register taken on ${days(n)}`),
    allSubjectsRow: "All subjects",
    cellAverage: (n: number | null) => (n === null ? "No marks yet" : `${n}%`),
    cellLine: (count: number, below: number | null) => (below === null ? tests(count) : `${tests(count)} · ${below} below`),
    noTest: "No test",
    compareNoTests: (term: string | null) =>
      term ? `No tests have been published for ${term} yet, so only attendance is compared.` : "No tests have been published this session yet, so only attendance is compared.",
    everyTestHeading: "Every test",
    everyTestHint: `Each ${terms.Section}'s own tests, counting its own children. Tests of the same subject and name share a row, dated by the first day any ${terms.Section} held one; where a ${terms.Section} has two of one name, each has a row of its own. A group drawn from more than one ${terms.Section} shows its test under each.`,
    testRowDay: (day: string | null) => (day ? (dayInWords(day) ?? day) : "No date"),
    testCellLine: (marked: number, absent: number, below: number | null) =>
      [`${marked} marked`, absent > 0 ? `${absent} absent` : null, below !== null && marked > 0 ? `${below} below` : null].filter(Boolean).join(" · "),
    classBelowHeading: "Below the pass mark",
    classBelowHint: (pass: number) =>
      `Children whose marks in a subject average under ${pass}%, ${terms.Section} by ${terms.Section}, for remedial teaching. Each name opens the child's page.`,
    classBelowNone: (pass: number) => `No child's marks in any subject average under ${pass}%.`,
    classBelowSubjects: (subjects: { subject: string; average: number }[]) => subjects.map((x) => `${x.subject} ${x.average}%`).join(", "),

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
    // A Section whose register the person doesn't read (#987): a principal in
    // charge of some Classes opens every Section in Classes, but reads only
    // the registers of her own Classes (attendance_read), so say that rather
    // than show its children with no days. Neutral words: the person may hold
    // no Classes at all, and the Section may have no Class teacher set.
    notYourRegisterLead: "Not your register",
    notYourRegisterLine: `You don't read this ${terms.Section}'s register`,
    notYourRegister: (label: string) => `You don't read ${label}'s register, so its attendance isn't shown here.`,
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
    // button-words-allow: the name Harsh gave this card (3 November 2026), kept whole
    termCard: "Attendance this term",
    termLead: (term: TermWords | null, percent: number | null) =>
      term === null ? "No term yet" : percent === null ? "Not taken yet" : `${shownPercent(percent)} present`,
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
    // Only remarks shared with the families after a parent-teacher meeting
    // (Harsh, 3 November 2026: the principal doesn't watch a teacher's work
    // in progress).
    remarksCard: "Remarks",
    remarksLead: (day: string | null) => (day ? `Shared on ${dayInWords(day) ?? day}` : "None shared yet"),
    remarksLine: (latest: { children: number; remarks: number } | null, next: string | null) =>
      latest
        ? `${remarks(latest.remarks)} about ${children(latest.children)}`
        : next
          ? `Next meeting: ${next}`
          : "Shared by the Class teacher after the meeting",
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

    // A Section's attendance today, read-only, opened from its card. Whoever
    // may take it (the admin since #1051, the principal since migration
    // 20261128000000) opens the register from it.
    attendanceTitle: (label: string) => `Attendance in ${label} today`,
    attendanceTab: (label: string) => `Attendance in ${label} — Rahat`,
    takenBy: (names: string[]) => `Taken by ${names.join(" and ")}.`,
    // Said under "Attendance not taken yet.", so it gives the reason only.
    notTaken: "The staff who take this class's attendance mark it in the register.",
    openRegister: "Attendance register",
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
      percent === null ? "The register has nothing for this term yet." : `${shownPercent(percent)} present, over the ${days(taken)} the register was taken.`,
    termNone: (next: TermWords | null) =>
      next ? `${next.name} starts on ${dayInWords(next.startsOn) ?? next.startsOn}. Attendance shows here from then.` : "No terms are set for this session yet. The admin sets them in School set-up.",
    termChoose: "Term",
    orderLabel: "Order",
    byRoll: "By roll number",
    lowestFirst: "Lowest attendance first",
    termCols: { roll: "Roll", name: "Name", present: "Present", absent: "Absent", leave: "On leave", days: "Days marked", percent: "Attendance" },
    /** A child's figure in the table: one decimal, as everywhere else (#1237); a dash with no marked day. */
    termPercent: (percent: number | null) => (percent === null ? "—" : shownPercent(percent)),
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
    /** The link back to it from one notice. */
    noticesBack: (label: string) => `${label} notices`,
    noticesTab: (label: string) => `Notices to ${label}'s families — Rahat`,
    noticesIntro: (label: string) =>
      `Every notice that reached the families of the children in ${label} this session, whoever sent it, newest first. Each opens the notice and how it's going.`,
    noticesNone: (label: string) => `No notice has reached ${label}'s families this session.`,
    noticesNoneHint: "The notices teachers, the principal and the office send to these families show here.",
    noticeFrom: (sender: string, to: string, when: string) => `From ${sender}, to ${to} · ${when}`,
    noticeReach: (families: number, label: string) => `Reached ${peopleCount(families, true)} in ${label}`,
    noticeDone: (done: number, families: number, due: string) => `${done} of ${families} done · deadline ${due}`,
    urgent: "Urgent",

    // The remarks shared with a Section's families, opened from its card.
    remarksTitle: (label: string) => `Remarks for ${label}`,
    remarksTab: (label: string) => `Remarks for ${label} — Rahat`,
    remarksIntro: (label: string) =>
      `What teachers wrote about each child in ${label}, as their families read it. Remarks show here once the Class teacher shares them after the parent-teacher meeting.`,
    remarksNone: (label: string) => `No remarks have been shared with ${label}'s families this session.`,
    remarksNoneHint: (next: string | null) =>
      next
        ? `The next parent-teacher meeting is on ${next}. The Class teacher shares the remarks after it.`
        : "The Class teacher shares the remarks after each parent-teacher meeting.",
    meetingChoose: "Shared on",
    meetingChip: (day: string) => dayInWords(day) ?? day,
    meetingHeading: (day: string) => `Shared on ${dayInWords(day) ?? day}`,
    meetingFacts: (count: { children: number; remarks: number }, next: string | null) =>
      `${remarks(count.remarks)} about ${children(count.children)}${next ? ` · next meeting ${next}` : ""}`,
    childRemarks: (roll: string | null, n: number) => `${roll ? `Roll ${roll}` : "No roll number"} · ${remarks(n)}`,
    openChild: (name: string) => `Open ${name}'s page`,

    // What is coming up for a Section's Class, opened from its card.
    comingUpTitle: (label: string) => `Coming up for ${label}`,
    comingUpTab: (label: string) => `Coming up for ${label} — Rahat`,
    comingUpHint: (className: string) => `The next 30 days in the school calendar, for ${className} or the whole school.`,
    comingUpNone: "Nothing in the next 30 days.",
    wholeCalendar: "The whole school calendar",

    // How a Section is doing, from its published marks (Harsh, 3 November
    // 2026): the card, then all subjects, one subject and one test.
    doingCard: (label: string) => `How ${label} is doing`,
    doingLead: (average: number | null) => (average === null ? "No marks yet" : `${average}% on average`),
    doingLine: (average: number | null, lowest: { subject: string; average: number | null } | null, term: string | null, count: number) =>
      average === null
        ? `${term ?? "This session"} · a test counts once it's published`
        : lowest
          ? `Lowest: ${lowest.subject}, ${lowest.average}%`
          : `${term ?? "This session"} · ${tests(count)}`,
    doingTab: (label: string) => `How ${label} is doing — Rahat`,
    doingIntro:
      "From the marks teachers have published. Each average counts every mark as a share of its test's full marks; a child who was absent isn't counted.",
    passMarkIs: (pass: number) => `Pass mark ${pass}%, as set in School set-up.`,
    noPassMark: "No pass mark is set in School set-up, so no child is counted as below one.",
    wholeSession: "Whole session",
    average: (n: number) => `${n}% on average`,
    doingScope: (term: string | null, count: number, subjectCount: number, lowest: { subject: string; average: number | null } | null) =>
      [`${term ?? "This session"}, across ${tests(count)} in ${subjects(subjectCount)}`, lowest ? `lowest: ${lowest.subject}, ${lowest.average}%` : null]
        .filter(Boolean)
        .join(" · "),
    doingBelow: (n: number) =>
      n === 0 ? "No child is below the pass mark in any subject." : `${children(n)} ${isAre(n)} below the pass mark in at least one subject.`,
    doingNone: (term: string | null) => (term ? `No tests have been published for ${term} yet.` : "No tests have been published this session yet."),
    doingNoneHint: "A test counts here once its teacher publishes it.",
    noMarks: "No marks to count yet",
    subjectsHeading: "Subjects",
    subjectLine: (count: number, below: number | null) =>
      below === null ? tests(count) : `${tests(count)} · ${below === 0 ? "none" : children(below)} below the pass mark`,

    // One subject.
    subjectTitle: (subject: string, label: string) => `${subject} in ${label}`,
    subjectTab: (subject: string, label: string) => `${subject} in ${label} — Rahat`,
    subjectFacts: (term: string | null, teachers: string[], pass: number | null) =>
      [term ?? "Whole session", teachers.length > 0 ? `taught by ${listInWords(teachers)}` : null, pass !== null ? `pass mark ${pass}%` : null]
        .filter(Boolean)
        .join(" · "),
    subjectScope: (count: number, first: number | null, latest: number | null) =>
      count >= 2 && first !== null && latest !== null ? `Across ${tests(count)} · ${first}% in the first, ${latest}% in the latest` : `Across ${tests(count)}`,
    subjectBelow: (n: number) =>
      n === 0 ? "No child is below the pass mark across these tests." : `${children(n)} ${isAre(n)} below the pass mark across these tests.`,
    subjectNone: (subject: string, term: string | null) =>
      term ? `No ${subject} tests have been published for ${term} yet.` : `No ${subject} tests have been published this session yet.`,
    testsHeading: "Tests, in the order they were held",
    heldOn: (day: string | null, outOf: string) => (day ? `Held on ${day} · out of ${outOf}` : `Out of ${outOf}`),
    testLine: (highest: string | null, lowest: string | null, below: number | null, absent: number) =>
      [
        highest !== null && lowest !== null ? `Highest ${highest}, lowest ${lowest}` : "No marks to count",
        below !== null && highest !== null ? `${below} below the pass mark` : null,
        absent > 0 ? `${absent} absent` : null,
      ]
        .filter(Boolean)
        .join(" · "),
    belowHeading: "Below the pass mark",
    belowSubjectHint: (subject: string, pass: number) => `Children whose ${subject} marks here average under ${pass}%, by roll number.`,
    belowSubjectNone: (subject: string, pass: number) => `No child's ${subject} marks here average under ${pass}%.`,
    rollNo: (roll: string | null) => (roll ? `Roll ${roll}` : "No roll number"),

    // One test.
    testTitle: (subject: string, name: string) => (subject ? `${subject}, ${name}` : name),
    testTab: (subject: string, name: string, label: string) => `${subject ? `${subject}, ` : ""}${name}, ${label} — Rahat`,
    testFacts: (day: string | null, outOf: string, marked: number, absent: number, pass: number | null) =>
      [day ? `Held on ${day}` : null, `out of ${outOf}`, `${children(marked)} marked`, absent > 0 ? `${absent} absent` : null, pass !== null ? `pass mark ${pass}%` : null]
        .filter(Boolean)
        .join(" · ")
        .replace(/^./, (x) => x.toUpperCase()),
    statAverage: "Class average",
    statMiddle: "Middle mark",
    statHighest: "Highest",
    statLowest: "Lowest",
    marksOf: (n: string, outOf: string) => `${n} of ${outOf}`,
    percent: (n: number) => `${n}%`,
    middleHint: (n: string) => `Half the class got ${n} or more`,
    spreadHeading: "How the marks spread",
    spreadHint: (marked: number) =>
      `Children in each band, out of the ${marked} who were marked. A mark on the line between two bands counts in the higher one.`,
    band: (fromPct: number, toPct: number) => (fromPct === 0 ? `Under ${toPct}%` : toPct === 100 ? `${fromPct}% or more` : `${fromPct} to ${toPct}%`),
    bandMarks: (from: string, to: string, first: boolean) => (first ? `under ${to} marks` : `${from} to ${to} marks`),
    spreadLabel: (bands: { name: string; count: number }[]) => `How the marks spread: ${bands.map((b) => `${b.name}, ${children(b.count)}`).join("; ")}.`,
    belowTestHint: (n: number, pass: number, passMarks: string, outOf: string) =>
      n === 0
        ? `No child got under ${pass}%, which is ${passMarks} of ${outOf}.`
        : `${children(n)} got under ${pass}%, which is under ${passMarks} of ${outOf}. By roll number.`,
    absentList: (names: string[]) => `Absent: ${listInWords(names)}.`,
    absentName: (name: string, roll: string | null) => (roll ? `${name} (roll ${roll})` : name),
    everyMark: "All marks",
    noTestMarks: "This test has no marks to count yet.",
  };
}

export type ClassesWords = ReturnType<typeof classesWords>;
