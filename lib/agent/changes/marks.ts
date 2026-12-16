/**
 * Saving marks on a test's mark sheet (step 1's marks flow;
 * docs/school-architecture.md, part 9): "Unit Test 2 maths 3-A: Aarav 18,
 * Riya 15, Ishaan absent" becomes a card, "Save these marks", that shows the
 * rows as they will look on the sheet, and once approved each mark is saved
 * by the sheet's own action, as typing it into its box would save it. Edit
 * opens one box per child.
 *
 * The Rahat bar, pull request 10 (the owner's decision 1a, 4 November 2026):
 * the marks are the teacher's working copy. Publish and Share stay her own
 * presses on the mark sheet, so no card publishes or shares a test. Undo
 * puts each child's mark back as it was (a number, absent, or none), unless
 * anyone has changed one since (./marks-run.ts).
 *
 * Pure, so the card in the browser draws and checks an edit with the rule
 * the server checks it with.
 */

import { z } from "zod";
import { MARKS_COPY } from "@/app/[school]/marks/copy";
import { formatMarks, parseMark } from "@/lib/marks/sheet";
import type { ChangeSpec } from "./spec";

export const MARKS_TOOL = "save_marks";

/** The most children one card marks: a teaching group is rarely past 60. */
export const MARKS_MAX = 80;

/** A mark as the card keeps it: a number with at most two decimals, or "absent". */
const MARK = /^(\d+(\.\d{1,2})?|absent)$/i;
const Mark = z.string().trim().regex(MARK, "a number, or absent");

export const SheetMarks = z
  .object({
    testId: z.guid(),
    /** The test's name, as the card names it ("Unit Test 2"). */
    test: z.string().trim().min(1).max(200),
    /** Its group, as Marks names it ("Mathematics, 3-A"). */
    group: z.string().trim().min(1).max(200),
    outOf: z.number().positive(),
    marks: z
      .array(
        z.object({
          studentId: z.guid(),
          // The child's name as the school recorded it, which has no limit (#1413).
          name: z.string().trim().min(1),
          rollNo: z.string().max(40).nullable(),
          mark: Mark,
          /** The child's mark when Rahat proposed the card; null for none. */
          was: Mark.nullable(),
        }),
      )
      .min(1)
      .max(MARKS_MAX),
  })
  .refine((p) => new Set(p.marks.map((m) => m.studentId)).size === p.marks.length, { message: "a child is named twice" })
  .refine((p) => p.marks.every((m) => isAbsent(m.mark) || (parseMark(m.mark, p.outOf).ok && m.mark.trim() !== "")), { message: "a mark is over the maximum" });
export type SheetMarks = z.infer<typeof SheetMarks>;

export function isAbsent(mark: string): boolean {
  return mark.trim().toLowerCase() === "absent";
}

/** A mark as the sheet's action takes it and the card compares it: "absent", or the number as Marks writes it ("18", "18.5"). */
export function sameMark(mark: string): string {
  return isAbsent(mark) ? "absent" : formatMarks(Number(mark.trim()));
}

/** A mark as the sheet shows it: "18", "Absent". */
export function markWords(mark: string): string {
  return isAbsent(mark) ? MARKS_COPY.sheet.absent : sameMark(mark);
}

export const marksChange: ChangeSpec<SheetMarks> = {
  tool: MARKS_TOOL,
  title: "Save these marks",
  schema: SheetMarks,
  lines: (p) => [
    `${p.test}, ${p.group}, out of ${formatMarks(p.outOf)}`,
    ...p.marks.map((m) => `${m.name}: ${markWords(m.mark)}${m.was !== null && sameMark(m.was) !== sameMark(m.mark) ? ` (was ${markWords(m.was)})` : ""}`),
  ],
  fields: (p) =>
    p.marks.map((m, i) => ({
      key: `marks.${i}.mark`,
      label: m.rollNo ? `${m.name}, roll ${m.rollNo}` : m.name,
      kind: "text" as const,
      hint: `A number up to ${formatMarks(p.outOf)}, or absent.`,
    })),
};

/** A card's title: "Save Unit Test 2 marks, Mathematics, 3-A". */
export const marksTitle = (test: string, group: string) => `Save ${test} marks, ${group}`;

/**
 * The line "What Rahat did for you" keeps for it (`rahat_steps.summary`, at
 * most 300 characters): "Saved Unit Test 2 marks for Mathematics, 3-A:
 * Aarav Mehta 18, Ishaan Rao absent", with "and N more" once the names run
 * long.
 */
export function marksSummary(test: string, group: string, marks: readonly { name: string; mark: string }[]): string {
  const head = `Saved ${test} marks for ${group}: `;
  const each = marks.map((m) => `${m.name.replace(/\s+/g, " ").trim()} ${isAbsent(m.mark) ? "absent" : sameMark(m.mark)}`);
  for (let shown = each.length; shown >= 1; shown--) {
    const list = shown < each.length ? [...each.slice(0, shown), `${each.length - shown} more`] : each;
    const line = head + (list.length === 1 ? list[0] : `${list.slice(0, -1).join(", ")} and ${list[list.length - 1]}`);
    if (line.length <= 300) return line;
  }
  const short = `${head}${marks.length} ${marks.length === 1 ? "child" : "children"}`;
  return short.length <= 300 ? short : short.slice(0, 299) + "…";
}
