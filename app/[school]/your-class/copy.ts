/**
 * The words of "Your Class" (app/[school]/your-class): a Class teacher's own
 * place for everything about their Section (the owner, 29 October 2026).
 * "Class" here is the everyday word for 8-B, as the owner wrote it. Plain
 * apostrophes, sentence case, no exclamation marks, English only.
 */

import type { DayCounts } from "@/lib/attendance/register";

export const YOUR_CLASS_COPY = {
  title: (label: string) => `Your Class: ${label}`,
  tabTitle: "Your Class — Rahat",
  heading: "Your Class",
  which: "You're the Class teacher of more than one class. Which one?",
  notClassTeacher: "Your Class is for Class teachers, and you aren't the Class teacher of a class today.",
  notClassTeacherHint: "If that's wrong, ask the admin to update it in School set-up.",
  today: "Today's attendance",
  todayCounts: (c: DayCounts) =>
    c.total === 0
      ? "No children are in this class today."
      : c.notMarked === 0
        ? `Everyone marked: ${c.present} present, ${c.absent} absent, ${c.onLeave} on leave`
        : `${c.total - c.notMarked} of ${c.total} marked`,
  takeAttendance: "Take attendance",
  seeAttendance: "Open the register",
  children: "Children",
  childrenCount: (n: number) => (n === 1 ? "1 child" : `${n} children`),
  results: "Results",
  resultsHint: "Every subject's published tests. A test shows here once its teacher publishes it.",
  dash: "—",
} as const;
