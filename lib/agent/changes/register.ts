/**
 * Marking a Section's register (the attendance register, step 5b;
 * docs/school-architecture.md, part 9): "Mark Aarav and Riya absent today"
 * becomes a card, "Mark 3-A's register: 3-A's register for Wednesday,
 * 4 November 2026. Absent: Aarav Mehta, Riya Kapoor (was Present)", and
 * once approved each mark is made by the register's own action, as a tap on
 * the register would make it. Edit opens one choice per child.
 *
 * The Rahat bar, pull request 9. Undo puts each child back as they were:
 * an earlier mark is marked again, and a child who had none is unmarked
 * again through take_back_attendance_mark() (migration 20261104210000),
 * unless anyone has changed a mark since (./register-run.ts).
 *
 * Pure, so the card in the browser draws and checks an edit with the rule
 * the server checks it with.
 */

import { z } from "zod";
import { ATTENDANCE_COPY } from "@/app/[school]/sections/[sectionId]/attendance/copy";
import { ATTENDANCE_STATUSES, type AttendanceStatus } from "@/lib/attendance/register";
import { dayInWords } from "../cards";
import type { ChangeSpec } from "./spec";

export const REGISTER_TOOL = "mark_register";

/** The most children one card marks: a Section's register is rarely past 60. */
export const REGISTER_MAX = 80;

const Status = z.enum(ATTENDANCE_STATUSES);

export const RegisterMarks = z
  .object({
    sectionId: z.guid(),
    /** The Section's label, as the card names it ("3-A"). */
    section: z.string().trim().min(1).max(40),
    day: z.iso.date(),
    marks: z
      .array(
        z.object({
          studentId: z.guid(),
          // The child's name as the school recorded it, which has no limit (#1413).
          name: z.string().trim().min(1),
          rollNo: z.string().max(40).nullable(),
          status: Status,
          /** The child's mark when Rahat proposed the card; null for none. */
          was: Status.nullable(),
        }),
      )
      .min(1)
      .max(REGISTER_MAX),
  })
  .refine((p) => new Set(p.marks.map((m) => m.studentId)).size === p.marks.length, { message: "a child is named twice" });
export type RegisterMarks = z.infer<typeof RegisterMarks>;

const label = (s: AttendanceStatus) => ATTENDANCE_COPY.statuses[s];

/** "Absent: Aarav Mehta, Riya Kapoor (was Present)", one line a mark, in the register's order of marks. */
function linesByMark(marks: RegisterMarks["marks"]): string[] {
  return ATTENDANCE_STATUSES.flatMap((status) => {
    const these = marks.filter((m) => m.status === status);
    if (these.length === 0) return [];
    const names = these.map((m) => (m.was && m.was !== status ? `${m.name} (was ${label(m.was)})` : m.name));
    return [`${label(status)}${these.length > 3 ? ` (${these.length})` : ""}: ${names.join(", ")}`];
  });
}

export const registerChange: ChangeSpec<RegisterMarks> = {
  tool: REGISTER_TOOL,
  title: "Mark the register",
  schema: RegisterMarks,
  lines: (p) => [`${p.section}'s register for ${dayInWords(p.day)}`, ...linesByMark(p.marks)],
  fields: (p) =>
    p.marks.map((m, i) => ({
      key: `marks.${i}.status`,
      label: m.rollNo ? `${m.name}, roll ${m.rollNo}` : m.name,
      kind: "choice" as const,
      options: ATTENDANCE_STATUSES.map((s) => ({ value: s, label: label(s) })),
    })),
};

/** A card's title: "Mark 3-A's register". */
export const registerTitle = (section: string) => `Mark ${section}'s register`;

/**
 * The line "What Rahat did for you" keeps for it (`rahat_steps.summary`, at
 * most 300 characters): "Marked 3-A's register for Wednesday, 4 November
 * 2026: Aarav Mehta and Riya Kapoor absent", with "and N more" once the
 * names run long.
 */
export function registerSummary(section: string, day: string, marks: readonly { name: string; status: AttendanceStatus }[]): string {
  const head = `Marked ${section}'s register for ${dayInWords(day)}: `;
  const groups = ATTENDANCE_STATUSES.map((status) => ({ status, names: marks.filter((m) => m.status === status).map((m) => m.name.replace(/\s+/g, " ").trim()) })).filter(
    (g) => g.names.length > 0,
  );
  const words = (cut: number) =>
    groups
      .map((g) => {
        const shown = g.names.length > cut ? [...g.names.slice(0, cut), `${g.names.length - cut} more`] : g.names;
        const list = shown.length === 1 ? shown[0] : `${shown.slice(0, -1).join(", ")} and ${shown[shown.length - 1]}`;
        return `${list} ${label(g.status).toLowerCase()}`;
      })
      .join("; ");
  for (let cut = Math.max(1, ...groups.map((g) => g.names.length)); cut >= 1; cut--) {
    const line = head + words(cut);
    if (line.length <= 300) return line;
  }
  const short = `${head}${marks.length} ${marks.length === 1 ? "child" : "children"}`;
  return short.length <= 300 ? short : short.slice(0, 299) + "…";
}
