/**
 * Cover, from the Rahat bar (docs/timetable.md, "From the Rahat bar"; the
 * owner's timetable decisions of 15 November 2026). First, "I can't come":
 * a teacher tells Rahat they can't come tomorrow, or for Period 3 today, and
 * Rahat proposes the absence their home page's "I can't come today" sends
 * (lib/agent/changes/cover.ts). Nothing is sent until they press Approve.
 *
 * Only for the person asking, and only when the form is theirs: someone who
 * teaches a lesson this session. Marking a colleague absent stays on the
 * Cover page, with whoever arranges that colleague's cover. The reads are
 * the home page's and My calendar's own (readMyAbsences() and
 * readMyLessons() in app/[school]/cover/read.ts), under the person's own
 * sign-in, by their own staff row: the bell times of today's session, their
 * absences still to come, and their lessons and covers on the days asked.
 * The database checks every rule again when the card is approved.
 *
 * The reads are handed in, so the tests run without a database.
 */

import { z } from "zod";
import { ABSENCE_REASONS, coverCopy, dayNamed } from "@/app/[school]/cover/copy";
import { readMyAbsences, readMyLessons, type MyAbsences } from "@/app/[school]/cover/read";
import { addDays, daysBetween, type DatedCalendar } from "@/lib/calendar/days";
import { readSchoolCalendars } from "@/lib/calendar/read";
import { readData } from "@/lib/supabase/read-guard";
import { DEFAULT_TERMS } from "@/lib/terms";
import type { TeachingSlot } from "@/lib/timetable/my-lessons";
import { CARD_WAITING } from "../cards";
import { absenceWhen, LESSONS_NAMED, REPORT_ABSENCE_TOOL, ReportAbsence, reportAbsenceChange } from "../changes/cover";
import { clockInIndia, clockWords } from "../schedule";
import type { StaffToolContext } from "./context";
import type { AnyRahatTool, RahatTool } from "./shape";

/** The furthest ahead an absence may start, and the longest it may last after its first day (report_absence()). */
const AHEAD = 14;
const LONGEST = 30;

/** The covers of theirs a card names one by one; the rest are counted on one line. */
const COVERS_NAMED = 5;

const C = coverCopy(DEFAULT_TERMS);

export type CoverToolReads = {
  now(): Date;
  /** The person's own staff id at the school, or null when they have none there. */
  me(ctx: StaffToolContext): Promise<string | null>;
  calendars(ctx: StaffToolContext): Promise<DatedCalendar[]>;
  /** What their home page's "I can't come today" is built from (readMyAbsences()). */
  absences(ctx: StaffToolContext, staffId: string, calendars: readonly DatedCalendar[]): Promise<MyAbsences>;
  /** Their lessons and covers on the days, as My calendar draws them (readMyLessons()). */
  lessons(ctx: StaffToolContext, staffId: string, from: string, to: string, calendars: readonly DatedCalendar[]): Promise<TeachingSlot[]>;
};

const actorOf = (ctx: StaffToolContext, staffId: string) => ({ supabase: ctx.db, schoolId: ctx.schoolId, staffId });

export const REAL_COVER_TOOL_READS: CoverToolReads = {
  now: () => new Date(),
  async me(ctx) {
    const row = readData(await ctx.db.from("staff").select("id").eq("school_id", ctx.schoolId).eq("user_id", ctx.userId).maybeSingle());
    return row?.id ?? null;
  },
  calendars: (ctx) => readSchoolCalendars(ctx.db, ctx.schoolId),
  absences: (ctx, staffId, calendars) => readMyAbsences(actorOf(ctx, staffId), ctx.today, calendars),
  lessons: (ctx, staffId, from, to, calendars) => readMyLessons(actorOf(ctx, staffId), from, to, calendars),
};

/** A period's name without spacing, punctuation or case: "period 3" and "Period-3" are one. */
const squash = (s: string) => s.normalize("NFC").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
/** The digits in a period's name, "Period 3" and "3rd period" alike: "3". */
const digits = (s: string) => s.replace(/\D/g, "");

/** The period a name fits: the same name whatever its spacing or case; else the only one with the same number. */
export function periodNamed<P extends { name: string }>(periods: readonly P[], asked: string): P | null {
  const key = squash(asked);
  if (key.length === 0) return null;
  const same = periods.filter((p) => squash(p.name) === key);
  if (same.length === 1) return same[0];
  const n = digits(asked);
  if (n.length === 0) return null;
  const numbered = periods.filter((p) => digits(p.name) === n);
  return numbered.length === 1 ? numbered[0] : null;
}

/** Whether an absence still standing covers some of these days and periods, as report_absence() asks it. */
function overlaps(a: { startsOn: string; endsOn: string; periodIds: readonly string[] | null }, from: string, to: string, periodIds: readonly string[] | null): boolean {
  if (a.endsOn < from || a.startsOn > to) return false;
  if (a.periodIds === null || periodIds === null) return true;
  return a.periodIds.some((id) => periodIds.includes(id));
}

type Input = { from: string | null; to: string | null; periods: string[] | null; reason: (typeof ABSENCE_REASONS)[number] | null };

/** A card's line cut to its longest, so one long group's name never stops the card. */
const clip = (line: string, most: number) => (line.length <= most ? line : `${line.slice(0, most - 1).trimEnd()}…`);

const no = (notProposed: string, line: string, more: Record<string, unknown> = {}) => ({ output: { notProposed, ...more }, line });

export function coverTools(ctx: StaffToolContext, reads: CoverToolReads = REAL_COVER_TOOL_READS): AnyRahatTool[] {
  const reportAbsence: RahatTool<Input> = {
    name: REPORT_ABSENCE_TOOL,
    does: "draft",
    description: `Tells the school that THIS PERSON can't come, as "${C.cantCome.heading}" on their home page does: today or a day in the next ${AHEAD} days, for the whole day or only some periods of one day, or for several days (at most 31), with a reason only if they gave one. Use it when a teacher says they can't come, will be away or are unwell for a day or some periods. It proposes a card naming the days, the lessons that will need cover and any cover of theirs it calls off; nothing is sent until they press Approve, and then whoever arranges cover for their classes sees it at once and chooses who covers each one. Never for a colleague: whoever arranges that colleague's cover marks them absent on the Cover page.`,
    input: z.object({
      from: z.iso.date().nullable().describe("The first day they can't come, YYYY-MM-DD; null for today"),
      to: z.iso.date().nullable().describe("The last day they can't come, YYYY-MM-DD; null when it is one day"),
      periods: z
        .array(z.string().trim().min(1).max(40))
        .min(1)
        .max(12)
        .nullable()
        .describe('Only when they named some periods of one day, as they named them ("Period 3", "3"); null for the whole day or days'),
      reason: z.enum(ABSENCE_REASONS).nullable().describe("unwell, personal, training (a course or workshop), school_duty (away on the school's work) or other; null when they gave no reason"),
    }),
    async run(input) {
      if (ctx.who.admin) return no("The admin teaches no lesson, so there is no absence to tell the school about.", "The admin teaches no lesson");
      const from = input.from ?? ctx.today;
      const to = input.to ?? from;
      if (to < from) return no("The last day comes before the first.", "Days the wrong way round");
      if (from < ctx.today) return no(`${dayNamed(from)} has passed. An absence is told from today on.`, "A day that has passed");
      if (from > addDays(ctx.today, AHEAD) || daysBetween(from, to) > LONGEST) return no(C.errors.when, "Too far ahead or too long");
      if (input.periods !== null && from !== to) return no(C.form.somePeriodsOneDay, "Periods for several days");

      const [staffId, calendars] = await Promise.all([reads.me(ctx), reads.calendars(ctx)]);
      if (!staffId) return no("This person has no staff record at this school.", "No staff record");
      const mine = await reads.absences(ctx, staffId, calendars);
      if (!mine.teaches) {
        return no(`This person teaches no lesson this session, so no class of theirs needs cover and "${C.cantCome.heading}" is not on their home page.`, "Teaches no lesson");
      }

      const nowAt = clockInIndia(reads.now());
      let periods: { id: string; name: string; endsAt: string }[] | null = null;
      if (input.periods !== null) {
        // The periods are named from today's bell times, which a later session replaces.
        if (mine.sessionEndsOn !== null && from > mine.sessionEndsOn) {
          return no(`${dayNamed(from)} is in the next session, whose periods Rahat can't name yet. Say the whole day instead, or tell Rahat on a day of the new session.`, "Periods of the next session");
        }
        const found: { id: string; name: string; endsAt: string }[] = [];
        for (const asked of input.periods) {
          const p = periodNamed(mine.periods, asked);
          if (!p) return no(`No period called "${asked}" in the school's bell times. Ask which of these they mean.`, "Which period?", { periods: mine.periods.map((x) => x.name) });
          if (from === ctx.today && p.endsAt <= nowAt) return no(`${p.name} is already over today (it ended at ${clockWords(p.endsAt)}).`, "A period that is over");
          if (!found.some((f) => f.id === p.id)) found.push(p);
        }
        const order = new Map(mine.periods.map((p, i) => [p.id, i] as const));
        periods = found.sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));
      }
      const periodIds = periods?.map((p) => p.id) ?? null;
      const periodNames = periods === null ? null : new Set(periods.map((p) => p.name));
      const periodName = (id: string) => mine.periods.find((p) => p.id === id)?.name;

      const standing = mine.absences.find((a) => a.withdrawnAt === null && overlaps(a, from, to, periodIds));
      if (standing) {
        const when =
          standing.startsOn !== standing.endsOn
            ? `from ${dayNamed(standing.startsOn)} to ${dayNamed(standing.endsOn)}`
            : standing.periodIds === null
              ? `on ${dayNamed(standing.startsOn)}, the whole day`
              : `on ${dayNamed(standing.startsOn)}, ${standing.periodIds.flatMap((id) => periodName(id) ?? []).join(", ")}`;
        return no(`This person already said they can't come ${when}. To change it, they press "${C.cantCome.takeBack}" beside it on their home page, then tell Rahat again.`, "Already away then");
      }

      const slots = await reads.lessons(ctx, staffId, from, to, calendars);
      const inPeriods = (s: TeachingSlot) => periodNames === null || periodNames.has(s.period);
      // Today's lessons that are over need no cover, and report_absence() calls off only covers still to come.
      const stillToCome = (s: TeachingSlot, at: "startsAt" | "endsAt") => s.day > ctx.today || s[at] > nowAt;
      const lessons = slots.filter((s) => s.role === "teach" && !s.away && inPeriods(s) && stillToCome(s, "endsAt"));
      const covers = slots.filter((s) => s.role === "cover" && inPeriods(s) && stillToCome(s, "startsAt"));
      const oneDay = from === to;
      const lessonLine = (s: TeachingSlot) => clip(`${oneDay ? "" : `${dayNamed(s.day)}: `}${s.period}, ${s.what}`, 200);

      const checked = ReportAbsence.safeParse({
        startsOn: from,
        endsOn: to,
        periodIds,
        reason: input.reason,
        when: clip(absenceWhen(from, to, periods?.map((p) => p.name) ?? null), 300),
        lessons: lessons.slice(0, LESSONS_NAMED).map(lessonLine),
        moreLessons: Math.max(0, lessons.length - LESSONS_NAMED),
        coversOff: [
          ...covers.slice(0, COVERS_NAMED).map((s) => clip(`Your cover of ${s.period}, ${s.what}${s.teacher ? ` for ${s.teacher}` : ""} on ${dayNamed(s.day)} is called off, and that class needs cover again.`, 300)),
          ...(covers.length > COVERS_NAMED ? [`${covers.length - COVERS_NAMED} more of your covers then are called off too.`] : []),
        ],
        overAt: from === ctx.today && periods !== null ? periods.reduce((first, p) => (p.endsAt < first ? p.endsAt : first), periods[0]!.endsAt) : null,
      });
      if (!checked.success) return no("This could not be put on a card.", "Nothing to propose");
      return {
        output: { waiting: CARD_WAITING, lessonsNeedingCover: lessons.length, ...(covers.length > 0 ? { theirCoversCalledOff: covers.length } : {}) },
        line: `Card waiting: can't come, ${checked.data.when}`,
        card: { tool: REPORT_ABSENCE_TOOL, title: reportAbsenceChange.title, proposal: checked.data, cannotUndo: false },
      };
    },
  };
  return [reportAbsence];
}
