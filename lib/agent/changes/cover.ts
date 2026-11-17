/**
 * "I can't come" from the Rahat bar (docs/timetable.md, "From the Rahat
 * bar"; the owner's timetable decisions of 15 November 2026): a teacher
 * tells Rahat they can't come, and Rahat proposes the same absence their
 * home page's "I can't come today" sends. Today or a day in the next 14, the
 * whole day or some periods of one day, or several days (at most 31), with a
 * reason from the form's short list.
 *
 * The card names the days, the reason, the lessons that will need cover and
 * any cover of theirs it calls off, as the database does when someone away
 * would otherwise be covering (report_absence()). Edit changes only the
 * reason: other days or periods are another question to Rahat, so the
 * lessons on the card always match the days on it.
 *
 * Only ever the person asking: the card carries no staff id, and the server
 * half (./cover-run.ts) sends it as the signed-in person's own absence.
 *
 * Pure, so the card in the browser draws and checks an edit with the same
 * rule the server checks it with.
 */

import { z } from "zod";
import { ABSENCE_REASONS, coverCopy, type AbsenceReason } from "@/app/[school]/cover/copy";
import { DEFAULT_TERMS } from "@/lib/terms";
import { dateWords } from "../schedule";
import type { ChangeField, ChangeSpec } from "./spec";

export const REPORT_ABSENCE_TOOL = "report_absence";

/** The lessons a card names one by one; the rest are counted. */
export const LESSONS_NAMED = 8;

const C = coverCopy(DEFAULT_TERMS);

export const ReportAbsence = z
  .object({
    startsOn: z.iso.date(),
    endsOn: z.iso.date(),
    /** Null for the whole day or days; otherwise some periods of one day, by their ids. */
    periodIds: z.array(z.guid()).min(1).max(20).nullable(),
    reason: z.enum(ABSENCE_REASONS).nullable(),
    /** When, as the card says it: "Wednesday, 18 November 2026, the whole day". */
    when: z.string().trim().min(1).max(300),
    /** The lessons that will need cover, a line each as the card names them, at most LESSONS_NAMED. */
    lessons: z.array(z.string().trim().min(1).max(200)).max(LESSONS_NAMED),
    /** How many more lessons than those named. */
    moreLessons: z.number().int().min(0).max(2000),
    /** The person's covers in those days that this calls off, a line each. */
    coversOff: z.array(z.string().trim().min(1).max(300)).max(40),
    /**
     * For some periods of a day: the time ("HH:MM", India) the first of them
     * ends; once that time has passed on the card's day the card is out of
     * date and sends nothing, since the database does not ask whether a
     * period is over. Null for a whole day or days.
     */
    overAt: z
      .string()
      .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
      .nullable()
      .optional(),
  })
  .refine((p) => p.startsOn <= p.endsOn && (p.periodIds === null || p.startsOn === p.endsOn), "Some periods are for one day only.");
export type ReportAbsence = z.infer<typeof ReportAbsence>;

export const ABSENCE_CARD_WORDS = {
  title: "I can't come",
  reason: (r: AbsenceReason) => `Reason: ${C.reasons[r]}`,
  lessonsHead: (n: number) => (n === 1 ? "Your lesson then, which will need cover:" : `Your ${n} lessons then, which will need cover:`),
  more: (n: number) => (n === 1 ? "and 1 more" : `and ${n} more`),
  noLessons: "You teach no lesson then, so no class needs cover.",
  sees: "Whoever arranges cover for your classes sees it at once and chooses who covers each one.",
} as const;

/** When an absence is, in a card's line: "Wednesday, 18 November 2026, the whole day", "…, Period 2 and Period 3", "… to Friday, 20 November 2026". */
export function absenceWhen(startsOn: string, endsOn: string, periodNames: readonly string[] | null): string {
  if (startsOn !== endsOn) return `${dateWords(startsOn)} to ${dateWords(endsOn)}`;
  if (periodNames === null || periodNames.length === 0) return `${dateWords(startsOn)}, the whole day`;
  const names = periodNames.length <= 2 ? periodNames.join(" and ") : `${periodNames.slice(0, -1).join(", ")} and ${periodNames[periodNames.length - 1]}`;
  return `${dateWords(startsOn)}, ${names}`;
}

const FIELDS: readonly ChangeField[] = [
  {
    key: "reason",
    label: C.form.reason,
    kind: "choice",
    optional: true,
    options: [{ value: "", label: C.form.reasonNone }, ...ABSENCE_REASONS.map((r) => ({ value: r, label: C.reasons[r] }))],
    hint: C.form.reasonHint,
  },
];

export const reportAbsenceChange: ChangeSpec<ReportAbsence> = {
  tool: REPORT_ABSENCE_TOOL,
  title: ABSENCE_CARD_WORDS.title,
  schema: ReportAbsence,
  lines: (p) => {
    const total = p.lessons.length + p.moreLessons;
    return [
      p.when,
      ...(p.reason ? [ABSENCE_CARD_WORDS.reason(p.reason)] : []),
      ...(total === 0 ? [ABSENCE_CARD_WORDS.noLessons] : [ABSENCE_CARD_WORDS.lessonsHead(total), ...p.lessons, ...(p.moreLessons > 0 ? [ABSENCE_CARD_WORDS.more(p.moreLessons)] : [])]),
      ...p.coversOff,
      ABSENCE_CARD_WORDS.sees,
    ];
  },
  fields: FIELDS,
};

/** The line "What Rahat did for you" keeps for it (`rahat_steps.summary`, at most 300 characters). */
export function absenceSummary(p: Pick<ReportAbsence, "when">): string {
  const line = `Told the school you can't come: ${p.when}`;
  return line.length <= 300 ? line : `${line.slice(0, 299).trimEnd()}…`;
}
