/**
 * The words of the principal's "Substitutions this month" (docs/timetable.md,
 * "Substitutions this month"): the tile under "Your school at a glance" on the
 * home page and its page of each teacher's count. Numbers per teacher only,
 * never the covers one by one, and never pay: the owner's decision 8a of 15
 * November 2026 keeps pay outside Rahat.
 */

import { monthWords } from "@/lib/pay/payslip";
import type { CoverMonth } from "@/lib/timetable/cover-month";

const covers = (n: number) => (n === 1 ? "1 substitution" : `${n} substitutions`);
const teachers = (n: number) => (n === 1 ? "1 teacher" : `${n} teachers`);

export const COVER_MONTH_WORDS = {
  tile: {
    label: "Substitutions this month",
    /** Under the count: "covers in November 2026, by 6 teachers". */
    line: (n: number, by: number, month: string) => `${n === 1 ? "substitution" : "substitutions"} in ${month}, by ${teachers(by)}`,
    ahead: (n: number) => (n === 1 ? "1 of them is still to come" : `${n} of them are still to come`),
    none: (month: string) => `No substitutions in ${month} yet.`,
    see: "See each teacher's substitutions",
    failed: "Couldn't count this month's substitutions just now. Reload the page to try again.",
  },
  page: {
    back: "Back to your home",
    title: (month: string) => `Substitutions in ${month}`,
    intro:
      "How many periods each teacher substituted for an absent colleague, as confirmed on the Substitution page. A substitution on a day the school closed after it was confirmed is not counted. Rahat only counts substitutions: any pay for them is settled outside Rahat.",
    months: "Other months",
    previous: (month: string) => `← ${month}`,
    next: (month: string) => `${month} →`,
    summary: (n: number, by: number) => `${covers(n)} by ${teachers(by)}.`,
    ahead: (n: number) => (n === 1 ? "1 of them is still to come." : `${n} of them are still to come.`),
    none: (month: string, past: boolean) => (past ? `No teacher substituted for a colleague in ${month}.` : `No substitutions in ${month} yet.`),
    caption: (month: string) => `Each teacher's substitutions in ${month}, the most first`,
    teacher: "Teacher",
    count: "Substitutions",
    substitute: "Taught the lesson",
    supervision: "Sat with the class",
    later: "Still to come",
    unnamed: "A former member of staff",
    others: (month: string, past: boolean) => (past ? `Everyone else on the staff had no substitutions in ${month}.` : `Everyone else on the staff has no substitutions in ${month} so far.`),
  },
};

/** What the tile says: its label, the count large (when there is one), the line under it, and a quieter line. */
export type CoverTileWords = { label: string; count: string | null; line: string; detail: string | null; failed: boolean };

export function coverTileWords(tile: CoverMonth | { failed: true }): CoverTileWords {
  const w = COVER_MONTH_WORDS.tile;
  if ("failed" in tile) return { label: w.label, count: null, line: w.failed, detail: null, failed: true };
  const month = monthWords(tile.month);
  if (tile.covers === 0) return { label: w.label, count: null, line: w.none(month), detail: null, failed: false };
  return {
    label: w.label,
    count: String(tile.covers),
    line: w.line(tile.covers, tile.teachers.length, month),
    detail: tile.ahead > 0 ? w.ahead(tile.ahead) : null,
    failed: false,
  };
}
