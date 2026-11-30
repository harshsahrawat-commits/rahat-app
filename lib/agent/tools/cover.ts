/**
 * Cover, from the Rahat bar (docs/timetable.md, "From the Rahat bar"; the
 * owner's timetable decisions of 15 November 2026).
 *
 * "Who is substituting in 3-A's Period 2?" (`section_timetable`): one Section's
 * lessons on one day, with each lesson's teacher and room and who covers it
 * while a cover stands, as every member of staff reads them
 * (readSectionDay()). Absences are not read, so it never says who is away
 * or why: a lesson with no cover is the timetable's.
 *
 * "I can't come" (`report_absence`): a teacher tells Rahat they can't come
 * tomorrow, or for Period 3 today, and Rahat proposes the absence their home
 * page's "I can't come today" sends (lib/agent/changes/cover.ts). Nothing is
 * sent until they press Approve.
 *
 * A later day away is leave, as on the home page's form, when the school
 * offers a kind of leave: Rahat proposes the Leave page's application for it
 * instead (apply_for_leave, ./leave.ts; the coordinator's decision of 17
 * November 2026 for the leave flow's pull request 5). Until then a later day
 * was a plain absence here. Today, at such a school, is an emergency
 * (docs/leave.md, "Same-day emergency leave"): the card needs one of its three
 * reasons and a line in the person's own words, and Rahat asks for whichever
 * they did not give rather than guessing it.
 *
 * "Arrange cover" (`arrange_cover`): whoever arranges cover asks Rahat to
 * cover a day, and Rahat proposes a cover for each period still needing one
 * in the Classes they arrange for: the Cover page's own suggestion
 * (readCoverPage(), lib/timetable/suggest.ts), or the colleague they named,
 * from those the page offers for that period. Approve is the page's Confirm
 * (lib/agent/changes/arrange-cover.ts); a period nobody is free for stays
 * for the Cover page. Changing or calling off a cover stays on the page.
 *
 * "I can't come" is only for the person asking. Someone who teaches a lesson
 * this session may say a day, several days or some periods of today, as
 * their home page's form does. At a school that keeps leave, someone who
 * teaches nothing may send today's emergency, for the whole day only, as the
 * Leave page sends it (ApplyForm.tsx). Marking a colleague absent stays on
 * the Cover page, with whoever arranges that colleague's cover. Its reads are
 * the home page's and My calendar's own (readMyAbsences() and
 * readMyLessons() in app/[school]/cover/read.ts), under the person's own
 * sign-in, by their own staff row: the bell times of today's session, their
 * absences still to come, and their lessons and covers on the days asked.
 * The database checks every rule again when the card is approved.
 *
 * The reads are handed in, so the tests run without a database.
 */

import { z } from "zod";
import { listInWords } from "@/app/[school]/admin/calendar/helpers";
import { ABSENCE_REASONS, EMERGENCY_REASONS, coverCopy, dayNamed, isEmergencyReason } from "@/app/[school]/cover/copy";
import { readCoverPage, readMyAbsences, readMyLessons, readSectionDay, type CoverPage, type MyAbsences, type SectionDay } from "@/app/[school]/cover/read";
import { readLeaveTypeChoices, type LeaveTypeChoice } from "@/app/[school]/leave/read";
import { addDays, daysBetween, type DatedCalendar } from "@/lib/calendar/days";
import { readSchoolCalendars } from "@/lib/calendar/read";
import { readData } from "@/lib/supabase/read-guard";
import { DEFAULT_TERMS } from "@/lib/terms";
import type { CoverRow, DayPeriod } from "@/lib/timetable/cover-day";
import type { TeachingSlot } from "@/lib/timetable/my-lessons";
import { CARD_WAITING, dayInWords } from "../cards";
import { ARRANGE_CARD_WORDS, ARRANGE_COVER_TOOL, ArrangeCover, arrangeCoverChange, COVERS_ON_A_CARD } from "../changes/arrange-cover";
import { absenceWhen, LESSONS_NAMED, REPORT_ABSENCE_TOOL, ReportAbsence, reportAbsenceChange } from "../changes/cover";
import { APPLY_LEAVE_TOOL } from "../changes/leave";
import { clockInIndia, clockWords, dateWords } from "../schedule";
import { findSection, noSuchSection, type StaffToolContext } from "./context";
import { personNamed } from "./setup-teaching";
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
  /** One Section's lessons on a day, with their teachers, rooms and covers (readSectionDay()). */
  sectionDay(ctx: StaffToolContext, sectionId: string, day: string, calendars: readonly DatedCalendar[]): Promise<SectionDay>;
  /** The Cover page for a day, as the person sees it: who is away in the Classes they arrange for, and Rahat's suggestions (readCoverPage()). */
  coverPage(ctx: StaffToolContext, day: string, calendars: readonly DatedCalendar[]): Promise<CoverPage>;
  /** The kinds of leave the school offers today (readLeaveTypeChoices()): with any, a later day away is leave. */
  leaveKinds(ctx: StaffToolContext): Promise<LeaveTypeChoice[]>;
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
  sectionDay: (ctx, sectionId, day, calendars) => readSectionDay(ctx.db, ctx.schoolId, sectionId, day, calendars),
  // The page says whose leave the person may end, their own included, so it is read as them.
  async coverPage(ctx, day, calendars) {
    return readCoverPage({ supabase: ctx.db, schoolId: ctx.schoolId, staffId: await REAL_COVER_TOOL_READS.me(ctx) }, day, ctx.today, calendars);
  },
  leaveKinds: (ctx) => readLeaveTypeChoices(ctx.db, ctx.schoolId),
};

/** How far from today a Section's day may be asked: a week back, and as far ahead as cover is arranged. */
const SECTION_BACK = 7;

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

type Input = { from: string | null; to: string | null; periods: string[] | null; reason: (typeof ABSENCE_REASONS)[number] | null; words?: string | null };

/** A card's line cut to its longest, so one long group's name never stops the card. */
const clip = (line: string, most: number) => (line.length <= most ? line : `${line.slice(0, most - 1).trimEnd()}…`);

const no = (notProposed: string, line: string, more: Record<string, unknown> = {}) => ({ output: { notProposed, ...more }, line });

/** A lesson's words fit what the person called it: its subject or group, one of its Sections, or all of it ("Hindi", "3-A"). */
export function lessonFits(label: string, asked: string): boolean {
  const key = squash(asked);
  return key.length > 0 && (squash(label) === key || label.split(",").some((part) => squash(part) === key));
}

type ArrangeInput = { day: string | null; teacher: string | null; choices: { period: string; lesson: string | null; person: string }[] | null };

/** A period needing cover, as the card takes it. */
type Need = { row: CoverRow; teacherId: string; period: DayPeriod; lesson: string };

/** The colleagues free for a period, as the model is told them, best first. */
const FREE_NAMED = 8;

export function coverTools(ctx: StaffToolContext, reads: CoverToolReads = REAL_COVER_TOOL_READS): AnyRahatTool[] {
  const reportAbsence: RahatTool<Input> = {
    name: REPORT_ABSENCE_TOOL,
    does: "draft",
    description: `Tells the school that THIS PERSON can't come, as "${C.cantCome.heading}" on their home page does: today, for the whole day or only some periods, or from today for several days (at most 31), with a reason only if they gave one. Use it when a teacher says they can't come, will be away or are unwell today, and, at a school that offers a kind of leave, when anyone else on the staff says so for today (an emergency), though they teach no lesson. At a school that offers a kind of leave, today is an emergency: it needs one of three reasons (unwell, family_emergency or other) and a line in their own words on what happened, both as they said them; when either is missing, ask them, never guess. A later day away is leave, which ${APPLY_LEAVE_TOOL} applies for; only when the school offers no kind of leave does this tell the school of a day in the next ${AHEAD} days, and it says so. It proposes a card naming the days, the lessons that will need a substitute and any substitution of theirs it calls off; nothing is sent until they press Approve, and then whoever arranges substitutions for their classes sees it at once and chooses who takes each one. Never for a colleague: whoever arranges that colleague's substitution marks them absent on the Substitution page.`,
    input: z.object({
      from: z.iso.date().nullable().describe("The first day they can't come, YYYY-MM-DD; null for today"),
      to: z.iso.date().nullable().describe("The last day they can't come, YYYY-MM-DD; null when it is one day"),
      periods: z
        .array(z.string().trim().min(1).max(40))
        .min(1)
        .max(12)
        .nullable()
        .describe('Only when they named some periods of one day, as they named them ("Period 3", "3"); null for the whole day or days'),
      reason: z
        .enum(ABSENCE_REASONS)
        .nullable()
        .describe(
          "unwell (unwell or medical), family_emergency, personal, training (a course or workshop), school_duty (away on the school's work) or other; null when they gave no reason. For today at a school that offers leave, only unwell, family_emergency or other",
        ),
      words: z
        .string()
        .trim()
        .min(1)
        .max(300)
        .nullable()
        .optional()
        .describe("What happened, in their own words, as they said it (\"My father is in hospital\"); null when they said nothing more. Needed for today at a school that offers leave"),
    }),
    async run(input) {
      if (ctx.who.admin) return no("The admin teaches no lesson, so there is no absence to tell the school about.", "The admin teaches no lesson");
      const from = input.from ?? ctx.today;
      const to = input.to ?? from;
      if (to < from) return no("The last day comes before the first.", "Days the wrong way round");
      if (from < ctx.today) return no(`${dayNamed(from)} has passed. An absence is told from today on.`, "A day that has passed");
      // A later day away is leave, as on the home page's form (AbsenceForm.tsx), when the school offers a kind of
      // leave: however far ahead, and for half a day rather than some periods. Asked of the school's kinds
      // themselves, so it holds between two sessions too, when the home page shows no form.
      const kinds = await reads.leaveKinds(ctx);
      if (from > ctx.today) {
        if (kinds.length > 0) {
          return no(
            `${dayNamed(from)} is a later day, and a later day away is leave at this school: propose it with ${APPLY_LEAVE_TOOL} (the kind of leave, the days, half a day if so), which goes to whoever approves their leave. "${C.cantCome.heading}" is for today.`,
            "A later day is leave",
            { useInstead: APPLY_LEAVE_TOOL, kinds: kinds.map((t) => t.name) },
          );
        }
      }
      // Today, at a school that keeps leave, is an emergency: its reason and their words, as they said them.
      const emergency = kinds.length > 0 && from === ctx.today;
      const words = input.words?.trim() || null;
      if (emergency && (!isEmergencyReason(input.reason) || words === null)) {
        return no(
          `Today is an emergency at this school: it is sent with its reason (unwell or medical, a family emergency, or another emergency) and a line in their own words on what happened, which only whoever approves their leave, the principal and the admin read. Ask them for ${
            isEmergencyReason(input.reason) ? "a line on what happened" : words === null ? "the reason and a line on what happened" : "the reason"
          }, then propose it again. Never guess either.`,
          "Ask the reason and their words",
          { reasons: [...EMERGENCY_REASONS] },
        );
      }

      const [staffId, calendars] = await Promise.all([reads.me(ctx), reads.calendars(ctx)]);
      if (!staffId) return no("This person has no staff record at this school.", "No staff record");
      const mine = await reads.absences(ctx, staffId, calendars);
      if (from > addDays(ctx.today, AHEAD) || daysBetween(from, to) > LONGEST) return no(C.errors.when, "Too far ahead or too long");
      if (input.periods !== null && from !== to) return no(C.form.somePeriodsOneDay, "Periods for several days");
      // Someone who teaches nothing has no class to cover; at a school that keeps leave their day away today is still an
      // emergency, which the Leave page sends the same way (ApplyForm.tsx), so only then does it go ahead without lessons.
      if (!mine.teaches && !emergency) {
        return no(`This person teaches no lesson this session, so no class of theirs needs a substitute and "${C.cantCome.heading}" is not on their home page.`, "Teaches no lesson");
      }
      // Some periods of today are a teacher's to send: the Leave page sends the emergency of someone who teaches nothing
      // for the whole day only, and so does Rahat (#919).
      if (!mine.teaches && input.periods !== null) {
        return no("This person teaches no lesson, so today's emergency is for the whole day, as the Leave page sends it. Ask whether to send the whole day.", "Whole day only");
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
        // An approved leave's row has "Open Leave" in place of the take-back button: the Leave page ends it, so the days are given back.
        if (standing.source === "leave") {
          return no(`This person is on approved leave ${when}. They cancel it, or say they are back, on the Leave page.`, "On leave then");
        }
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
        ...(emergency ? { emergency: true, note: words } : {}),
        when: clip(absenceWhen(from, to, periods?.map((p) => p.name) ?? null), 300),
        lessons: lessons.slice(0, LESSONS_NAMED).map(lessonLine),
        moreLessons: Math.max(0, lessons.length - LESSONS_NAMED),
        coversOff: [
          ...covers.slice(0, COVERS_NAMED).map((s) => clip(`Your substitution for ${s.period}, ${s.what}${s.teacher ? ` for ${s.teacher}` : ""} on ${dayNamed(s.day)} is called off, and that class needs a substitute again.`, 300)),
          ...(covers.length > COVERS_NAMED ? [`${covers.length - COVERS_NAMED} more of your substitutions then are called off too.`] : []),
        ],
        overAt: periods !== null ? periods.reduce((first, p) => (p.endsAt < first ? p.endsAt : first), periods[0]!.endsAt) : null,
      });
      if (!checked.success) return no("This could not be put on a card.", "Nothing to propose");
      return {
        output: { waiting: CARD_WAITING, lessonsNeedingSubstitution: lessons.length, ...(covers.length > 0 ? { theirSubstitutionsCalledOff: covers.length } : {}) },
        line: `Card waiting: can't come, ${checked.data.when}`,
        card: { tool: REPORT_ABSENCE_TOOL, title: reportAbsenceChange.title, proposal: checked.data, cannotUndo: false },
      };
    },
  };
  const sectionTimetable: RahatTool<{ section: string; day: string | null; period: string | null }> = {
    name: "section_timetable",
    does: "read",
    description: `One Section's lessons on one day, period by period, as the timetable has them: each lesson's times, subject or group, teacher and room, and who takes it and how (teaching the lesson as a substitute, or sitting with the class as supervision) while a substitution stands. Use it for "Who is substituting in 3-A's Period 2?", "Who takes 4-A after lunch today?" or "What does 8-B have on Friday?". Any day from ${SECTION_BACK} days ago to ${AHEAD} days ahead. It never says who is away or why: a lesson with no substitution listed is as the timetable has it, and Rahat can't tell from here whether its teacher is away and has no substitute yet; whoever arranges substitutions sees that on the Substitution page.`,
    input: z.object({
      section: z.string().trim().min(1).max(40).describe('The Section as the briefing names it ("3-A")'),
      day: z.iso.date().nullable().describe("The day, YYYY-MM-DD; null for today"),
      period: z.string().trim().min(1).max(40).nullable().describe('Only one period, as the person named it ("Period 2", "2"); null for the whole day'),
    }),
    async run({ section, day, period }) {
      const on = day ?? ctx.today;
      if (on < addDays(ctx.today, -SECTION_BACK) || on > addDays(ctx.today, AHEAD)) {
        return { output: { notRead: `Ask for a day from ${dayNamed(addDays(ctx.today, -SECTION_BACK))} to ${dayNamed(addDays(ctx.today, AHEAD))}.` }, line: "Too far from today" };
      }
      const found = findSection(await ctx.sections(), section);
      if (!found) return noSuchSection(await ctx.sections(), section);
      const data = await reads.sectionDay(ctx, found.id, on, await reads.calendars(ctx));
      const date = dayInWords(on);
      if (!data.session) return { output: { section: found.label, date, noSession: "No session of the school covers this day, so it has no timetable." }, line: "No session that day" };
      if (data.otherSession) return { output: { section: found.label, date, otherSession: `That day falls in another session of the school, and ${found.label} is a Section of this session, so it has no lessons then. Ask about a day in this session.` }, line: "Another session" };
      if (data.closed) return { output: { section: found.label, date, schoolClosed: `${found.label}'s Class is closed that day by the school calendar, so it has no lessons.` }, line: "Closed that day" };
      let lessons = data.lessons;
      if (period !== null) {
        const p = periodNamed(data.periods, period);
        if (!p) return { output: { section: found.label, date, notFound: `No period called "${period}" in that day's bell times.`, periods: data.periods.map((x) => x.name) }, line: "Which period?" };
        lessons = lessons.filter((l) => l.period === p.name);
        if (lessons.length === 0) return { output: { section: found.label, date, period: p.name, times: `${clockWords(p.startsAt)} to ${clockWords(p.endsAt)}`, noLesson: `${found.label} has no lesson in ${p.name} that day.` }, line: "No lesson in that period" };
      }
      const covered = lessons.filter((l) => l.cover !== null).length;
      return {
        output: {
          section: found.label,
          date,
          lessons: lessons.map((l) => ({
            period: l.period,
            times: `${clockWords(l.startsAt)} to ${clockWords(l.endsAt)}`,
            lesson: l.what,
            teacher: l.teacher,
            ...(l.room ? { room: l.room } : {}),
            ...(l.cover ? { takenBy: l.cover.name, how: l.cover.kind === "substitute" ? "teaches the lesson (substitute)" : "sits with the class (supervision)" } : {}),
          })),
          ...(lessons.length === 0 ? { nothing: `${found.label} has no lesson that day in the timetable.` } : {}),
        },
        line: `${lessons.length} ${lessons.length === 1 ? "lesson" : "lessons"}, ${covered} with a substitution`,
      };
    },
  };

  const arrangeCover: RahatTool<ArrangeInput> = {
    name: ARRANGE_COVER_TOOL,
    does: "draft",
    description: `For whoever arranges substitutions: proposes a substitution for each period that still needs one on one day, today or one of the next ${AHEAD}, in the Classes they arrange substitutions for, as the Substitution page suggests it (someone free then who teaches the class or the subject, with the fewest substitutions this month, within the school's substitution rules), or the colleague they named for a period. Use it for "Arrange substitutions for today", "Who should take Mrs Sharma's periods tomorrow?" or "Put Mr Khan on 3-A's Period 3". It proposes a card; nothing is a substitution until they press Approve, which confirms them all as the Substitution page's Confirm does, and each teacher then sees their substitution at once. A period nobody is free for is left for the Substitution page, or for them to name someone free then. Changing or calling off a substitution that stands, and marking a teacher absent, are on the Substitution page.`,
    input: z.object({
      day: z.iso.date().nullable().describe("The day, YYYY-MM-DD; null for today"),
      teacher: z.string().trim().min(1).max(80).nullable().describe("Only one absent teacher's periods, as the person named them; null for everyone away that day"),
      choices: z
        .array(
          z.object({
            period: z.string().trim().min(1).max(40).describe('The period, as they named it ("Period 3", "3")'),
            lesson: z.string().trim().min(1).max(80).nullable().describe('The Section or subject, only when two lessons in that period need a substitute ("3-A", "Hindi"); else null'),
            person: z.string().trim().min(1).max(80).describe("The colleague they want to take it, as they named them"),
          }),
        )
        .min(1)
        .max(20)
        .nullable()
        .describe("Only the periods they chose someone for themselves; null to take Rahat's suggestion for each"),
    }),
    async run({ day, teacher, choices }) {
      const on = day ?? ctx.today;
      if (on < ctx.today) return no(`${dayNamed(on)} has passed. Substitutions can be arranged only from today on.`, "A day that has passed");
      if (on > addDays(ctx.today, AHEAD)) return no(C.errors.coverWhen, "Too far ahead");
      const page = await reads.coverPage(ctx, on, await reads.calendars(ctx));
      if (page.kind === "not_yours") return no(C.notYours.body, "Others arrange substitutions here");
      if (page.kind === "no_session") return no(C.noSession, "No session that day");
      const periodOf = new Map(page.periods.map((p) => [p.id, p] as const));
      const name = (id: string) => page.names[id] || "A former member of staff";

      // Those away only: a leaver's lessons (leftOn) are arranged on the Substitution page (L6b).
      let away = page.teachers.filter((t) => !t.leftOn);
      if (teacher !== null) {
        const found = personNamed(
          away.map((t) => ({ id: t.staffId, name: name(t.staffId) })),
          teacher,
        );
        if (Array.isArray(found)) {
          if (found.length > 1) return no(`More than one teacher away that day fits "${teacher}".`, "Which teacher?", { fits: found.map((f) => f.name) });
          return no(`Nobody called "${teacher}" is away on ${dayNamed(on)} in the Classes you arrange substitutions for.`, "Not away that day", { away: away.map((t) => name(t.staffId)) });
        }
        away = away.filter((t) => t.staffId === found.id);
      }
      if (away.length === 0) return no(C.nobody(dayNamed(on)), "Nobody away");
      if (away.every((t) => t.rows.length === 0)) {
        return no(`${listInWords(away.map((t) => name(t.staffId)))} ${away.length === 1 ? "teaches" : "teach"} no lesson in the Classes you arrange substitutions for that day.`, "No lessons of theirs here");
      }

      const needs: Need[] = away
        .flatMap((t) => t.rows.filter((r) => r.status === "needs" && periodOf.has(r.periodId)).map((r) => ({ row: r, teacherId: t.staffId, period: periodOf.get(r.periodId)!, lesson: page.labels.lessons[r.groupId] ?? "" })))
        .sort((a, b) => a.period.startsAt.localeCompare(b.period.startsAt) || a.lesson.localeCompare(b.lesson, "en", { numeric: true }));
      if (needs.length === 0) return no("No period still needs a substitute that day: each has a substitute or is over. A substitution that stands is changed or called off on the Substitution page.", "Nothing needs a substitute");
      if (needs.length > COVERS_ON_A_CARD) return no(`More than ${COVERS_ON_A_CARD} periods need a substitute that day. Ask for one teacher at a time.`, "Too many periods");

      // The colleagues the person named, each from those the Cover page offers for that period.
      const chosen = new Map<string, { staffId: string; name: string; kind: "substitute" | "supervision"; full: boolean; coversThatDay: number }>();
      for (const c of choices ?? []) {
        const p = periodNamed(page.periods, c.period);
        if (!p) return no(`No period called "${c.period}" in that day's bell times.`, "Which period?", { periods: page.periods.map((x) => x.name) });
        const inPeriod = needs.filter((n) => n.period.id === p.id && (c.lesson === null || lessonFits(n.lesson, c.lesson)));
        if (inPeriod.length === 0) {
          return no(`No lesson that still needs a substitute in ${p.name}${c.lesson ? ` fits "${c.lesson}"` : ""} that day. A substitution that stands is changed on the Substitution page.`, "Not a period needing a substitute", {
            needingSubstitution: needs.map((n) => `${n.period.name}, ${n.lesson}`),
          });
        }
        if (inPeriod.length > 1) return no(`More than one lesson needs a substitute in ${p.name}. Say which, by its Section or subject.`, "Which lesson?", { lessons: inPeriod.map((n) => n.lesson) });
        const need = inPeriod[0]!;
        const who = personNamed(need.row.choices, c.person);
        if (Array.isArray(who)) {
          if (who.length > 1) return no(`More than one colleague free in ${p.name} fits "${c.person}".`, "Which colleague?", { fits: who.map((x) => x.name) });
          return no(`Nobody free in ${p.name} that day is called "${c.person}": they teach or substitute in another class then, are away, or are not on the staff.`, "Not free then", {
            freeThen: need.row.choices.slice(0, FREE_NAMED).map((x) => x.name),
          });
        }
        const before = chosen.get(need.row.lessonId);
        if (before && before.staffId !== who.staffId) return no(`Two colleagues were named for ${p.name}, ${need.lesson}. Say which one.`, "Which colleague?", { fits: [before.name, who.name] });
        chosen.set(need.row.lessonId, { staffId: who.staffId, name: who.name, kind: who.kind, full: who.full, coversThatDay: who.coversThatDay });
      }

      // The colleagues the person named take their periods first: nobody in two classes at once.
      const taken = new Map<string, string>();
      for (const n of needs) {
        const mine = chosen.get(n.row.lessonId);
        if (!mine) continue;
        const at = `${n.period.id}:${mine.staffId}`;
        if (taken.has(at)) return no(C.choose.sameTwice(mine.name, n.period.name), "Chosen twice", { lessons: [taken.get(at), n.lesson] });
        taken.set(at, n.lesson);
      }

      const covers: ArrangeCover["covers"] = [];
      const left: string[] = [];
      for (const n of needs) {
        const mine = chosen.get(n.row.lessonId);
        const s = n.row.suggestion;
        const pick = mine ?? (s ? { staffId: s.staffId, kind: s.kind } : null);
        if (!pick) {
          left.push(clip(ARRANGE_CARD_WORDS.left(n.period.name, n.lesson, name(n.teacherId)), 400));
          continue;
        }
        // Rahat's suggestion for a lesson whose colleague the person put on another lesson then.
        const other = mine ? undefined : taken.get(`${n.period.id}:${pick.staffId}`);
        if (other !== undefined) {
          left.push(clip(ARRANGE_CARD_WORDS.moved(n.period.name, n.lesson, name(n.teacherId), name(pick.staffId), other), 400));
          continue;
        }
        // A cover by a colleague who has left the school is the one this replaces.
        const was = n.row.coverLeft;
        const why = mine
          ? mine.full
            ? ARRANGE_CARD_WORDS.full(mine.coversThatDay)
            : ""
          : ` ${
              s!.reason.knows === "section"
                ? C.rahat.section(n.period.name, page.labels.sections[s!.reason.sectionId] ?? "")
                : s!.reason.knows === "subject"
                  ? C.rahat.subject(n.period.name, page.labels.subjects[n.row.groupId] ?? "")
                  : C.rahat.fewest(n.period.name, s!.reason.coversThisMonth)
            }`;
        const line = ARRANGE_CARD_WORDS.cover(n.period.name, n.lesson, name(n.teacherId), name(pick.staffId), pick.kind) + why + (was ? ARRANGE_CARD_WORDS.replaces(name(was)) : "");
        covers.push({ lessonId: n.row.lessonId, kind: pick.kind, staffId: pick.staffId, line: clip(line, 400), was });
      }
      if (covers.length === 0) {
        return no("Nobody is free within the school's substitution rules for the periods that still need a substitute that day. The person may name someone free then, or choose on the Substitution page.", "Nobody free", {
          periods: needs.map((n) => ({ period: n.period.name, lesson: n.lesson, teacher: name(n.teacherId), freeThen: n.row.choices.slice(0, FREE_NAMED).map((x) => x.name) })),
        });
      }
      // The card is out of date once the first of its periods is over on its day.
      const ends = needs.filter((n) => covers.some((c) => c.lessonId === n.row.lessonId)).map((n) => n.period.endsAt);
      const overAt = ends.reduce((first, e) => (e < first ? e : first), ends[0]!);
      const checked = ArrangeCover.safeParse({ day: on, when: dateWords(on), covers, left, overAt });
      if (!checked.success) return no("This could not be put on a card.", "Nothing to propose");
      return {
        output: { waiting: CARD_WAITING, substitutions: covers.length, ...(left.length > 0 ? { leftForTheSubstitutionPage: left.length } : {}) },
        line: `Card waiting: ${covers.length === 1 ? "1 substitution" : `${covers.length} substitutions`}, ${dayNamed(on)}`,
        card: { tool: ARRANGE_COVER_TOOL, title: arrangeCoverChange.title, proposal: checked.data, cannotUndo: true },
      };
    },
  };

  return [reportAbsence, sectionTimetable, arrangeCover];
}
