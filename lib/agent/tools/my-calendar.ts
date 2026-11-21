/**
 * My calendar, for every member of staff (the My calendar plan, pull request
 * 6; docs/my-calendar.md): the person's own calendar read between two dates,
 * a meeting or class Rahat sets up for them, proposed as a card, and
 * cancelling one of theirs, one day or all of it, as a card.
 *
 * "What's on my calendar this week?" reads exactly what My calendar draws
 * (lib/my-calendar/build.ts): the school's days, the person's reminders,
 * their promises with a date, the tasks Rahat runs for them, their
 * deadlines, their meetings and classes, those they set up and those
 * that invite them, and a teacher's lessons and the lessons they cover
 * (readMyLessons(); docs/timetable.md, "A teacher's own week"). Over more
 * than a week their ordinary lessons are left out, as the month leaves them
 * out; the covers and the lessons they are away for stay. The reads are the
 * page's own, under the person's own sign-in, so row security answers only
 * what is theirs; they take the person from the context, never from
 * Supabase Auth, so a run Rahat's clock started reads the same.
 *
 * "Set up an Olympiad class every Saturday at 4 pm for the Olympiad Maths
 * group" proposes "Add to calendar", which adds nothing until the person
 * presses Approve (lib/agent/changes/meetings.ts, meetings-run.ts). Who may
 * be invited is the database's answer, never this file's, as on the New
 * meeting or class page: meeting_audiences() names the groups (families
 * exactly as a notice of the person's reaches them, and the staff groups),
 * notice_children() the children whose parents they may invite, the
 * school's staff with a sign-in the colleagues, and meeting_reach() how
 * many it reaches today. A clash with another of the person's meetings, and
 * a day the school is closed, are said on the card, never refused (the plan,
 * "Clashes are mentioned, never blocked"; "Holidays do not cancel a class by
 * themselves").
 *
 * The reads are handed in, so the tests run without a database.
 */

import { z } from "zod";
import { classRuns, listInWords } from "@/app/[school]/admin/calendar/helpers";
import { readMyLessons } from "@/app/[school]/cover/read";
import { readTestsToMark } from "@/app/[school]/marks/waiting-reads";
import { addDays, daysBetween, schoolDayIn, type DatedCalendar } from "@/lib/calendar/days";
import { readSchoolCalendars } from "@/lib/calendar/read";
import { closedWhy } from "@/lib/calendar/words";
import { marksCalendar } from "@/lib/marks/sheet";
import { readMyLeaveSpans } from "@/app/[school]/leave/read";
import { myCalendarDays, weekWords, type CalendarEntry, type CalendarLeave, type MyCalendarFacts, type ShownRange } from "@/lib/my-calendar/build";
import { firstWeeklyDay, linkOk, MEETING_AUDIENCES, MEETING_FORM_WORDS, MEETING_LIMITS, reachesFamilies, tidyLink, type MeetingAudience } from "@/lib/my-calendar/meeting-form";
import { dayCancelled, dayTimes, lastDay, meetingDays, meetingFromRow, seriesOver, type MeetingSeries } from "@/lib/my-calendar/meetings";
import { MY_CALENDAR_WORDS } from "@/lib/my-calendar/words";
import type { TeachingSlot } from "@/lib/timetable/my-lessons";
import { audienceLabel, type AudienceRow } from "@/lib/notices/compose";
import { noticeWaitingItems } from "@/lib/notices/staff-items";
import { readReminders } from "@/lib/reminders/read";
import { readSchoolSettings } from "@/lib/settings/read";
import { readData } from "@/lib/supabase/read-guard";
import type { Json } from "@/lib/supabase/database.types";
import { enterMarksItem } from "@/lib/waiting/marks-items";
import { promiseItem, type OpenPromise } from "@/lib/waiting/promise-items";
import { CARD_WAITING, dayInWords } from "../cards";
import { ADD_MEETING_TOOL, AddMeeting, addMeetingChange, CANCEL_MEETING_TOOL, CancelMeeting, cancelMeetingChange, cancelWhen, daysFrom, MEET_DAYS, whenKey, type MeetDay, type MeetingInvite } from "../changes/meetings";
import { closedBy, readScheduledTasks } from "../scheduled-read";
import { clockWords, inIndia, readClock } from "../schedule";
import type { StaffToolContext } from "./context";
import { REAL_NOTICE_READS, type NoticeChild } from "./notices";
import type { AnyRahatTool, RahatTool } from "./shape";

/** The button someone invited presses in My calendar, named as it reads there (#664). */
const CANT_COME = `"${MY_CALENDAR_WORDS.card.meeting.cantCome}"`;

/** The longest stretch one read of the calendar covers: a month. */
export const MY_CALENDAR_SPAN = 31;

/** A meeting's length when the person names none: an hour, as the form starts. */
export const DEFAULT_MINUTES = 60;

/** How long a weekly one runs when the person names no last day and the session gives none: as the form does. */
const FALLBACK_WEEKS_DAYS = 90;

/** What one invitation may name at once, as the model asks for it. */
const NAMES_MAX = 30;

export type Colleague = { id: string; name: string };

export type Reach = { families: number; noSignIn: number; colleagues: number };

export type MyCalendarReads = {
  now(): Date;
  /** Everything My calendar is built from but the person's meetings, as app/[school]/calendar/my-calendar-reads.ts reads it. */
  facts(ctx: StaffToolContext, now: Date): Promise<Omit<MyCalendarFacts, "meetings">>;
  /** The person's meetings and classes, set up or invited to (staff_meetings()). */
  meetings(ctx: StaffToolContext): Promise<MeetingSeries[]>;
  /** A teacher's own lessons and covers on the days, as My calendar reads them (readMyLessons()); none for the admin. */
  teaching(ctx: StaffToolContext, from: string, to: string): Promise<TeachingSlot[]>;
  /** Their own approved leave touching the days asked, by their own staff row (readMyLeaveSpans()); never read for the admin, who takes no leave. */
  leave(ctx: StaffToolContext, from: string, to: string): Promise<CalendarLeave[]>;
  /** The school's calendars, for the closed days and the session's last day. */
  calendars(ctx: StaffToolContext): Promise<DatedCalendar[]>;
  /** The groups the person may invite (meeting_audiences()). */
  audiences(ctx: StaffToolContext): Promise<AudienceRow[]>;
  /** The colleagues the person may invite by name: the school's staff today who sign in, the person left out. */
  colleagues(ctx: StaffToolContext): Promise<Colleague[]>;
  /** The children whose parents the person may invite, matching a name or admission number (notice_children()). */
  children(ctx: StaffToolContext, search: string): Promise<NoticeChild[]>;
  /** How many these invitations reach today, or null when one of them is out of the person's reach (meeting_reach()). */
  reach(ctx: StaffToolContext, invites: readonly { audience: string; targets: string[] }[]): Promise<Reach | null>;
};

const OUT_OF_REACH = new Set(["meeting_out_of_reach", "meeting_audience_unknown", "meeting_invites", "meeting_not_staff"]);

export const REAL_MY_CALENDAR_READS: MyCalendarReads = {
  now: () => new Date(),
  async facts(ctx, now) {
    const { db, schoolId, slug, today } = ctx;
    const [calendars, settings, reminders, tasks, classesRes, promisesRes, noticesRes, tests] = await Promise.all([
      readSchoolCalendars(db, schoolId),
      readSchoolSettings(db, schoolId),
      readReminders(db, schoolId),
      readScheduledTasks(db, schoolId, ctx.userId),
      db.from("class_levels").select("id, name, sort_order").eq("school_id", schoolId).order("sort_order"),
      // The person's own promises with a date, not yet done and still true, as "Waiting for you" reads them (app/[school]/waiting.ts).
      db
        .from("personal_memory")
        .select("id, body, due_on, noted_at, source")
        .eq("school_id", schoolId)
        .eq("side", "staff")
        .eq("kind", "commitment")
        .is("replaced_at", null)
        .is("done_at", null)
        .is("until_on", null)
        .not("due_on", "is", null),
      db.rpc("staff_notices", { s: schoolId }),
      readTestsToMark({ supabase: db, schoolId }, today),
    ]);
    const classes = (readData(classesRes) ?? []).map((c) => ({ id: c.id, name: c.name }));
    const waiting = [
      ...(readData(promisesRes) ?? []).map((p) => promiseItem(slug, p as OpenPromise)),
      ...noticeWaitingItems(slug, readData(noticesRes) ?? []),
      ...tests.flatMap((t) => enterMarksItem(slug, t, today, marksCalendar(calendars, t.classLevelIds)) ?? []),
    ];
    return {
      today,
      now,
      calendars,
      classWords: (ids) => (ids.length === 0 ? MY_CALENDAR_WORDS.wholeSchool : listInWords(classRuns(new Set(ids), classes))),
      reminders,
      tasks,
      rules: { quiet: settings.quietHours, closed: closedBy(calendars) },
      waiting,
    };
  },
  async meetings(ctx) {
    return (readData(await ctx.db.rpc("staff_meetings", { s: ctx.schoolId })) ?? []).map(meetingFromRow);
  },
  async teaching(ctx, from, to) {
    // The admin teaches no lesson, as My calendar's own read has it.
    if (ctx.who.admin) return [];
    const [me, calendars] = await Promise.all([
      ctx.db.from("staff").select("id").eq("school_id", ctx.schoolId).eq("user_id", ctx.userId).maybeSingle(),
      readSchoolCalendars(ctx.db, ctx.schoolId),
    ]);
    const staffId = readData(me)?.id;
    return staffId ? readMyLessons({ supabase: ctx.db, schoolId: ctx.schoolId, staffId }, from, to, calendars) : [];
  },
  async leave(ctx, from, to) {
    const me = readData(await ctx.db.from("staff").select("id").eq("school_id", ctx.schoolId).eq("user_id", ctx.userId).maybeSingle());
    return me ? readMyLeaveSpans({ supabase: ctx.db, schoolId: ctx.schoolId, staffId: me.id }, from, to) : [];
  },
  calendars: (ctx) => readSchoolCalendars(ctx.db, ctx.schoolId),
  async audiences(ctx) {
    return readData(await ctx.db.rpc("meeting_audiences", { s: ctx.schoolId })) ?? [];
  },
  async colleagues(ctx) {
    const rows =
      readData(
        await ctx.db
          .from("staff")
          .select("id, full_name, joined_on, left_on")
          .eq("school_id", ctx.schoolId)
          .not("user_id", "is", null)
          .neq("user_id", ctx.userId)
          .order("full_name"),
      ) ?? [];
    return rows
      .filter((s) => (s.joined_on === null || s.joined_on <= ctx.today) && (s.left_on === null || s.left_on >= ctx.today))
      .map((s) => ({ id: s.id, name: s.full_name?.trim() || "A member of staff" }));
  },
  children: (ctx, search) => REAL_NOTICE_READS.children(ctx, search),
  async reach(ctx, invites) {
    const { data, error } = await ctx.db.rpc("meeting_reach", { p_school_id: ctx.schoolId, p_invites: invites as unknown as Json });
    if (error && ((error.hint && OUT_OF_REACH.has(error.hint)) || error.code === "42501")) return null;
    const row = readData({ data, error })?.[0];
    return { families: row?.family_count ?? 0, noSignIn: row?.no_sign_in_count ?? 0, colleagues: row?.staff_count ?? 0 };
  },
};

const squash = (s: string) => s.normalize("NFC").toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, "");

/** The one option a name fits: by its label whatever its spacing, dash or case, or the one label that holds it. */
export function pickByName<T extends { label: string }>(options: readonly T[], asked: string): T | null {
  const key = squash(asked);
  if (key.length === 0) return null;
  const same = options.filter((o) => squash(o.label) === key);
  if (same.length === 1) return same[0]!;
  const holds = options.filter((o) => squash(o.label).includes(key));
  return holds.length === 1 ? holds[0]! : null;
}

const HONORIFICS = new Set(["mr", "mrs", "ms", "miss", "dr", "sir", "madam", "maam", "shri", "smt", "ji"]);

/** A colleague's name split into its words, honorifics left out: "Mr Rao" is ["rao"]. */
const nameWords = (name: string) =>
  name
    .normalize("NFC")
    .toLowerCase()
    .replace(/\bma['’]am\b/gu, "maam") // one word, not "ma" and an "am" that fits nobody (#734)
    .split(/[^\p{L}\p{M}\p{N}]+/u)
    .filter((w) => w.length > 0 && !HONORIFICS.has(w));

/** The colleagues a name fits: every word of it begins a word of theirs ("Mr Rao" fits Rakesh Rao, "Sunita" fits Sunita Verma). */
export function colleaguesNamed(colleagues: readonly Colleague[], asked: string): Colleague[] {
  const want = nameWords(asked);
  if (want.length === 0) return [];
  const exact = colleagues.filter((c) => squash(c.name) === squash(asked));
  if (exact.length > 0) return exact;
  return colleagues.filter((c) => {
    const have = nameWords(c.name);
    return want.every((w) => have.some((h) => h.startsWith(w)));
  });
}

/** A title's words, without case or punctuation. */
const titleWords = (s: string) =>
  s
    .normalize("NFC")
    .toLowerCase()
    .split(/[^\p{L}\p{M}\p{N}]+/u)
    .filter((w) => w.length > 0);

/**
 * The person's meetings a name fits: the same title whatever the spacing or
 * case; else those whose title holds it; else those that have every word of
 * it ("Olympiad class" fits "Olympiad Maths class").
 */
export function meetingsNamed<T extends { title: string }>(meetings: readonly T[], asked: string): T[] {
  const key = squash(asked);
  if (key.length === 0) return [];
  const same = meetings.filter((m) => squash(m.title) === key);
  if (same.length > 0) return same;
  const holds = meetings.filter((m) => squash(m.title).includes(key) || key.includes(squash(m.title)));
  if (holds.length > 0) return holds;
  const want = titleWords(asked);
  return meetings.filter((m) => {
    const have = titleWords(m.title);
    return want.every((w) => have.some((h) => h.startsWith(w)));
  });
}

const childWords = (c: NoticeChild) => [c.name, c.place, c.admissionNo ? `admission no. ${c.admissionNo}` : null].filter(Boolean).join(", ");

/** An entry of the calendar as the model reads it: short, in words, with only what it holds. */
function entryWords(e: CalendarEntry): Record<string, unknown> {
  switch (e.kind) {
    case "school":
      return { schoolCalendar: e.label, what: e.what, for: e.detail, ...(e.marksDueOn ? { marksDueBy: dayInWords(e.marksDueOn) } : {}) };
    case "reminder":
      return { reminder: e.what, at: clockWords(e.at ?? "00:00"), ...(e.state === "done" ? { done: true } : {}), ...(e.every ? { repeats: e.every } : {}) };
    case "leave":
      return { onLeave: e.what, ...(e.half ? { half: e.half === "periods" ? "some periods" : `${e.half} half` } : {}) };
    case "promise":
      return { promise: e.what, ...(e.byRahat ? { notedByRahat: true } : {}) };
    case "task":
      return { taskRahatRuns: e.what, at: clockWords(e.at ?? "00:00"), when: e.every };
    case "deadline":
      return { deadline: e.what, ...(e.detail ? { detail: e.detail } : {}), ...(e.urgent ? { urgent: true } : {}) };
    case "lesson":
      return {
        lesson: e.what,
        period: e.period,
        times: e.times,
        ...(e.room ? { room: e.room } : {}),
        ...(e.role === "cover" ? { coversFor: e.teacher, how: e.coverKind } : {}),
        ...(e.away ? { away: true } : {}),
        ...(e.coveredBy ? { coveredBy: e.coveredBy.name, how: e.coveredBy.kind } : {}),
      };
    case "meeting":
      return {
        meeting: e.what,
        times: e.times,
        setUpBy: e.mine ? "this person" : e.organiser,
        repeats: e.repeat,
        ...(e.join ? { join: e.join } : {}),
        ...(e.place ? { place: e.place } : {}),
        ...(e.note ? { note: e.note } : {}),
        ...(e.cancelled ? { cancelled: e.cancelled === "day" ? "this day only" : "all of it" } : {}),
        ...(e.over ? { over: true } : {}),
        ...(e.closedWhy ? { heldThoughSchoolIsClosed: e.closedWhy } : {}),
        ...(e.mine ? { invites: e.invited, ...(e.cantCome.length > 0 ? { cantComeThisDay: e.cantCome } : {}) } : {}),
        ...(e.iCantCome ? { thisPersonSaidTheyCantCome: true } : {}),
      };
  }
}

/**
 * A stretch of days as My calendar's build reads it: up to a week as the
 * week shows it, longer as the month does, which leaves out the lessons a
 * teacher simply teaches.
 */
function stretch(from: string, to: string): ShownRange {
  const days: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) days.push(d);
  return { view: days.length > 7 ? "month" : "week", on: from, from, to, days, label: weekWords(from, to), month: null, previous: addDays(from, -7), next: addDays(to, 1) };
}

/** The day names the model gives, as the card's days of the week. */
const DayName = z.enum(MEET_DAYS);

type InviteAsk = { who: MeetingAudience; names: string[] };

type AddAsk = {
  title: string;
  on: string;
  at: string;
  minutes: number | null;
  weekly: MeetDay[] | null;
  until: string | null;
  link: string | null;
  place: string | null;
  note: string | null;
  invite: InviteAsk[];
};

type Refusal = { output: Record<string, unknown>; line: string };

const no = (notProposed: string, line: string, more: Record<string, unknown> = {}): Refusal => ({ output: { notProposed, ...more }, line });

/** What Rahat noticed about a new meeting's days: one closed, or held when another of the person's meetings is. */
export function noticedLines(
  m: { startsOn: string; startsAt: string; minutes: number; weekdays: number[]; untilOn: string | null },
  calendars: readonly DatedCalendar[],
  others: readonly MeetingSeries[],
  now: Date,
): string[] {
  const series: MeetingSeries = {
    id: "new",
    title: "",
    note: "",
    link: null,
    place: null,
    startsOn: m.startsOn,
    startsAt: m.startsAt,
    minutes: m.minutes,
    weekdays: m.weekdays,
    untilOn: m.untilOn,
    organiserName: "",
    mine: true,
    organiserLeftOn: null,
    invitedAt: now.toISOString(),
    changedAt: null,
    cancelledAt: null,
    daysOff: [],
    myCantCome: [],
    invited: null,
    cantCome: [],
  };
  const days = meetingDays(series, m.startsOn, m.untilOn ?? m.startsOn);
  const lines: string[] = [];

  const closed = days.map((d) => ({ d, why: closedWhy(schoolDayIn(calendars, d, null)) })).filter((x) => x.why !== null);
  if (m.weekdays.length === 0 && closed[0]) lines.push(MEETING_FORM_WORDS.closedOn(dayInWords(closed[0].d), closed[0].why!));
  else if (closed.length > 0) lines.push(MEETING_FORM_WORDS.closedDays(closed.length));

  const clashes = new Map<string, { title: string; at: string; first: string; more: number }>();
  for (const d of days) {
    const mine = dayTimes(series, d);
    for (const o of others) {
      if (seriesOver(o, now) || !meetingDays(o, d, d).includes(d) || dayCancelled(o, d) !== null || o.myCantCome.includes(d)) continue;
      const theirs = dayTimes(o, d);
      if (theirs.start < mine.end && mine.start < theirs.end) {
        const known = clashes.get(o.id);
        if (known) known.more += 1;
        else clashes.set(o.id, { title: o.title, at: clockWords(o.startsAt), first: d, more: 0 });
      }
    }
  }
  for (const c of [...clashes.values()].slice(0, 2)) {
    const tail = c.more > 0 ? `, and on ${c.more} more of its days` : "";
    lines.push(m.weekdays.length === 0 ? `You have ${c.title} at ${c.at} that day.` : `You have ${c.title} at ${c.at} on ${dayInWords(c.first)}${tail}.`);
  }
  return lines;
}

export function myCalendarTools(ctx: StaffToolContext, reads: MyCalendarReads = REAL_MY_CALENDAR_READS): AnyRahatTool[] {
  const myCalendar: RahatTool<{ from: string; to: string }> = {
    name: "my_calendar",
    does: "read",
    description: `This person's own calendar between two dates, at most ${MY_CALENDAR_SPAN} days apart, day by day, as My calendar shows it: the days the school is closed and why, the School calendar's exam weeks, PTMs and events, their own approved leave (its kind is theirs to see), their reminders, their promises with a date, the tasks Rahat runs for them, their deadlines (notices to act on, tests' marks to enter), their meetings and classes, those they set up and those a colleague invited them to, with the times, the joining link's service, the room, who set each up, a day cancelled, and for their own whom it invites and who can't come, and a teacher's lessons at their periods' times with the room, a lesson they are away for and who takes it as a substitute, and a colleague's lesson they take as a substitute. Over more than 7 days their ordinary lessons are left out, as the month leaves them out; ask for a week or less to list every lesson. Days with nothing are left out, and Sundays are closed and not listed. Nobody else's calendar can be read, the principal's and the admin's included.`,
    input: z.object({ from: z.iso.date().describe("The first day, YYYY-MM-DD"), to: z.iso.date().describe("The last day, YYYY-MM-DD") }),
    async run({ from, to }) {
      if (to < from) return { output: { notRead: "The second date comes before the first." }, line: "Dates the wrong way round" };
      if (daysBetween(from, to) > MY_CALENDAR_SPAN) return { output: { notRead: `Ask for at most ${MY_CALENDAR_SPAN} days at a time.` }, line: "Too many days" };
      const now = reads.now();
      const [facts, meetings, teaching, leave] = await Promise.all([
        reads.facts(ctx, now),
        reads.meetings(ctx),
        reads.teaching(ctx, from, to),
        ctx.who.admin ? [] : reads.leave(ctx, from, to),
      ]);
      const range = stretch(from, to);
      const days = myCalendarDays(range, { ...facts, meetings, teaching, leave });
      let count = 0;
      const listed = days.flatMap((d) => {
        const closed = d.allDay.find((e) => e.kind === "school" && e.closed);
        const items = [...d.allDay.filter((e) => !(e.kind === "school" && e.closed)), ...d.timed].map(entryWords);
        if (!closed && items.length === 0) return [];
        count += items.length;
        return [{ date: dayInWords(d.day), ...(closed ? { schoolClosed: closed.what } : {}), ...(items.length > 0 ? { items } : {}) }];
      });
      return {
        output: { from: dayInWords(from), to: dayInWords(to), days: listed, ...(listed.length === 0 ? { nothing: "Nothing is on this person's calendar on these days, and the school is open on each." } : {}) },
        line: `${count} on the calendar over ${days.length} ${days.length === 1 ? "day" : "days"}`,
        links: [{ href: `/${ctx.slug}/calendar?${range.view === "month" ? "view=month&" : ""}on=${from}`, title: "Open My calendar" }],
      };
    },
  };

  /** The invitations the person named, as add_meeting() takes them with the card's words, or why not. */
  async function resolveInvites(asked: readonly InviteAsk[]): Promise<{ ok: true; invites: MeetingInvite[] } | { ok: false; refusal: Refusal }> {
    const rows = await reads.audiences(ctx);
    const optionsOf = (audience: string) =>
      rows
        .filter((r) => r.audience === audience && r.target_id !== null)
        .sort((a, b) => a.sort_order - b.sort_order || a.label.localeCompare(b.label, "en", { numeric: true }))
        .map((r) => ({ id: r.target_id as string, label: r.label }));
    const has = (audience: string) => rows.some((r) => r.audience === audience);
    const writesToParents = has("school") || has("classes") || has("section") || has("group");
    const mayInvite = [
      ...new Set(rows.map((r) => r.audience)),
      ...(writesToParents && ctx.who.codes.includes("notices.send") ? ["child"] : []),
      "colleague",
    ];
    const invites: MeetingInvite[] = [];
    let colleagues: Colleague[] | null = null;

    for (const ask of asked) {
      const { who } = ask;
      const names = ask.names.map((n) => n.trim()).filter((n) => n.length > 0);
      if (who === "school" || who === "staff") {
        if (!has(who)) return { ok: false, refusal: no(`This person can't invite ${who === "school" ? "the parents of the whole school" : "all staff"}.`, "Not one of theirs", { mayInvite }) };
        invites.push({ audience: who, targets: [], label: audienceLabel(who, []) });
        continue;
      }
      if (who === "colleague") {
        if (names.length === 0) return { ok: false, refusal: no("Name the colleague to invite.", "Which colleague?") };
        colleagues ??= await reads.colleagues(ctx);
        for (const name of names) {
          const found = colleaguesNamed(colleagues, name);
          if (found.length !== 1) {
            return {
              ok: false,
              refusal:
                found.length === 0
                  ? no(`No colleague who signs in to Rahat here is called "${name}".`, "No such colleague")
                  : no(`More than one colleague fits "${name}". Ask the person which.`, "Several colleagues fit", { colleagues: found.map((c) => c.name) }),
            };
          }
          invites.push({ audience: "colleague", targets: [found[0]!.id], label: found[0]!.name });
        }
        continue;
      }
      if (who === "child") {
        if (!mayInvite.includes("child")) return { ok: false, refusal: no("This person can't invite one child's parents.", "Not one of theirs", { mayInvite }) };
        if (names.length === 0) return { ok: false, refusal: no("Name the child whose parents it is for.", "Which child?") };
        for (const name of names) {
          const found = await reads.children(ctx, name);
          const exact = found.filter((c) => squash(c.name) === squash(name) || (c.admissionNo !== null && squash(c.admissionNo) === squash(name)));
          const pick = found.length === 1 ? found : exact.length === 1 ? exact : [];
          if (pick.length !== 1) {
            return {
              ok: false,
              refusal:
                found.length === 0
                  ? no(`No child within this person's reach matches "${name}".`, "No such child")
                  : no(`More than one child matches "${name}". Ask the person which.`, "Several children match", { children: found.map(childWords) }),
            };
          }
          invites.push({ audience: "child", targets: [pick[0]!.id], label: audienceLabel("child", [pick[0]!.name]) });
        }
        continue;
      }
      // A Class, Section, teaching group, the teachers of a Class or of a subject: chosen from the person's own groups.
      const options = optionsOf(who);
      if (options.length === 0) return { ok: false, refusal: no(`This person can't invite ${who === "group" ? "a teaching group's parents" : "that group"}.`, "Not one of theirs", { mayInvite }) };
      if (names.length === 0) return { ok: false, refusal: no("Say which.", "Which ones?", { choices: options.map((o) => o.label) }) };
      const picked = names.map((n) => ({ asked: n, option: pickByName(options, n) }));
      const missing = picked.filter((p) => p.option === null).map((p) => p.asked);
      if (missing.length > 0) return { ok: false, refusal: no(`Not one this person may invite: ${missing.join(", ")}.`, "Not one of theirs", { choices: options.map((o) => o.label) }) };
      const chosen = [...new Map(picked.map((p) => [p.option!.id, p.option!] as const)).values()];
      if (who === "classes" || who === "staff_classes") {
        const order = new Map(options.map((o, i) => [o.id, i] as const));
        chosen.sort((a, b) => order.get(a.id)! - order.get(b.id)!);
        invites.push({ audience: who, targets: chosen.map((o) => o.id), label: audienceLabel(who, chosen.map((o) => o.label)) });
      } else {
        for (const o of chosen) invites.push({ audience: who, targets: [o.id], label: audienceLabel(who, [o.label]) });
      }
    }
    // The same group named twice is one invitation, as the database keeps it.
    const seen = new Set<string>();
    const unique = invites.filter((i) => {
      const key = `${i.audience}:${[...i.targets].sort().join(",")}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    if (unique.length === 0) return { ok: false, refusal: no(MEETING_FORM_WORDS.errors.nobody, "Nobody invited") };
    if (unique.length > MEETING_LIMITS.invites) return { ok: false, refusal: no(MEETING_FORM_WORDS.errors.tooMany, "Too many invitations") };
    return { ok: true, invites: unique };
  }

  const addToCalendar: RahatTool<AddAsk> = {
    name: ADD_MEETING_TOOL,
    does: "draft",
    description: [
      "Proposes a meeting or class for this person's calendar, as a card, inviting colleagues or families: an online meeting or class with the joining link they paste (Google Meet, Zoom or Teams; Rahat makes no links), or one in a room, held once or every week. It adds nothing: the person reads it on the card, edits it if they like, and presses Approve, Edit or Decline; Approve adds it, and everyone invited sees it on their calendar at once, with Join. Use it for a meeting or class with other people, never for a reminder to the person alone (set_reminder does that).",
      "Give the name as the person said it (\"Olympiad Maths class\"), the first day as YYYY-MM-DD, the start as they said it (\"4 pm\"), and the length in minutes (null when they named none: an hour). For one held every week, weekly is its days of the week and until its last day (null when they named none: the session's last day); for one held once, both are null. link is the joining link exactly as pasted, place a room for one held in person; null when not given. Add no fact they did not give.",
      "invite lists who is invited, each with names as the school names them: colleague (one or more colleagues by name), staff (all staff, no names), staff_classes (the teachers of one or more Classes), staff_subject (the teachers of a subject), school (the parents of the whole school, no names), classes (the parents of one or more Classes), section (the parents of a Section, \"4-A\"), group (the parents of a teaching group, such as an Olympiad or extra-lessons group), child (one child's parents, by name or admission number). Children have no sign-in of their own: inviting children means inviting their parents.",
      "When it answers with the groups the person may invite, or the colleagues or children a name fits, ask the person which they mean.",
    ].join(" "),
    input: z.object({
      title: z.string().trim().min(1).max(MEETING_LIMITS.title).describe("Its name, one line"),
      on: z.iso.date().describe("Its first day, YYYY-MM-DD"),
      at: z.string().trim().min(1).max(20).describe('The start time as the person said it ("4 pm", "16:00")'),
      minutes: z.number().int().min(MEETING_LIMITS.minMinutes).max(MEETING_LIMITS.maxMinutes).nullable().describe("How long, in minutes; null when they named none"),
      weekly: z.array(DayName).min(1).max(7).nullable().describe("For one held every week: its days of the week; null for one held once"),
      until: z.iso.date().nullable().describe("A weekly one's last day, YYYY-MM-DD; null when they named none, and for one held once"),
      link: z.string().trim().min(1).max(MEETING_LIMITS.link).nullable().describe("The joining link as pasted; null when none"),
      place: z.string().trim().min(1).max(MEETING_LIMITS.place).nullable().describe('A room or place for one held in person ("Room 12"); null when none'),
      note: z.string().trim().max(MEETING_LIMITS.note).nullable().describe("A short note for those invited, only when the person gave one; null otherwise"),
      invite: z
        .array(z.object({ who: z.enum(MEETING_AUDIENCES), names: z.array(z.string().trim().min(1).max(120)).max(NAMES_MAX) }))
        .min(1)
        .max(10)
        .describe("Who is invited; names [] for school and staff"),
    }),
    async run(ask) {
      const clock = readClock(ask.at);
      if (!clock) return no(`"${ask.at}" is not a time of day Rahat can read. Ask the person for one, such as 4 pm or 7:30 am.`, "Which time?");
      if (ask.on < ctx.today) return no(`${dayInWords(ask.on)} has passed (today is ${dayInWords(ctx.today)}). Ask for today or a later day.`, "A day that has passed");
      const now = reads.now();
      const weekly = ask.weekly !== null && ask.weekly.length > 0;
      if (!weekly && inIndia(ask.on, clock).getTime() <= now.getTime()) return no(`${clockWords(clock)} today has passed. Ask the person for a time still to come.`, "The time has passed");
      const minutes = ask.minutes ?? DEFAULT_MINUTES;

      let link: string | null = null;
      if (ask.link !== null) {
        link = tidyLink(ask.link);
        if (!linkOk(link)) return no(MEETING_FORM_WORDS.errors.link, "Not a joining link");
      }

      const calendars = await reads.calendars(ctx);
      let untilOn: string | null = null;
      let weekdays: number[] = [];
      if (weekly) {
        weekdays = [...new Set(ask.weekly!.map((d) => MEET_DAYS.indexOf(d) + 1))].sort((a, b) => a - b);
        const far = addDays(ask.on, MEETING_LIMITS.untilDays);
        if (ask.until !== null) {
          if (ask.until < ask.on) return no(MEETING_FORM_WORDS.errors.untilBefore, "Last day before the first");
          if (ask.until > far) return no(MEETING_FORM_WORDS.errors.untilFar, "Runs too long");
          untilOn = ask.until;
        } else {
          const session = calendars.find((c) => c.startsOn <= ask.on && ask.on <= c.endsOn);
          untilOn = session && session.endsOn >= ask.on && session.endsOn <= far ? session.endsOn : addDays(ask.on, FALLBACK_WEEKS_DAYS);
        }
        if (!firstWeeklyDay(ask.on, weekdays, untilOn)) return no(MEETING_FORM_WORDS.errors.noDays, "No day falls between");
      }

      const resolved = await resolveInvites(ask.invite);
      if (!resolved.ok) return resolved.refusal;
      const invites = resolved.invites;
      const reach = await reads.reach(
        ctx,
        invites.map((i) => ({ audience: i.audience, targets: i.targets })),
      );
      if (reach === null) return no(MEETING_FORM_WORDS.errors.outOfReach, "Out of reach");
      if (reach.families + reach.colleagues === 0) {
        const families = invites.some((i) => reachesFamilies(i.audience));
        return no(
          `${MEETING_FORM_WORDS.reaches(0, 0)}${families ? " A teaching group reaches only the children enrolled in it, so an extra-lessons group with no children in it yet reaches no family until the admin ticks its children under School set-up." : ""}`,
          "Nobody to reach",
        );
      }

      const meetings = await reads.meetings(ctx);
      const when = { startsOn: ask.on, startsAt: clock, minutes, weekdays, untilOn };
      const lines = noticedLines(when, calendars, meetings, now);
      const proposal = {
        title: ask.title.replace(/\s+/g, " ").trim(),
        startsOn: ask.on,
        at: clockWords(clock),
        minutes,
        days: weekly ? daysFrom(weekdays) : null,
        untilOn,
        link,
        place: ask.place,
        note: ask.note ?? "",
        invites,
        reaches: reach,
        noticed: null as { when: string; lines: string[] } | null,
      };
      if (lines.length > 0) proposal.noticed = { when: whenKey(proposal), lines };
      const checked = AddMeeting.safeParse(proposal);
      if (!checked.success) return no("This meeting could not be put on a card.", "Nothing to propose");
      return {
        output: { waiting: CARD_WAITING, reaches: MEETING_FORM_WORDS.reaches(reach.families, reach.colleagues) },
        line: `Card waiting: ${proposal.title}, reaching ${reach.families} families and ${reach.colleagues} colleagues`,
        card: { tool: ADD_MEETING_TOOL, title: addMeetingChange.title, proposal: checked.data, cannotUndo: true },
      };
    },
  };

  const cancelMeeting: RahatTool<{ meeting: string; on: string | null }> = {
    name: CANCEL_MEETING_TOOL,
    does: "draft",
    description:
      `Proposes cancelling one of this person's own meetings or classes, as a card: one day of a weekly one ("cancel Saturday's Olympiad class"), or every day still to come. It cancels nothing: the person presses Approve, Edit or Decline, and Approve cancels it and tells everyone invited. Give the meeting's name as the person said it, and on as the day to cancel, YYYY-MM-DD, or null for all of it. Only the person who set a meeting up can cancel it; someone it invites presses ${CANT_COME} on it in My calendar instead. When it answers that more than one fits, ask which.`,
    input: z.object({
      meeting: z.string().trim().min(1).max(MEETING_LIMITS.title).describe("The meeting's or class's name, as the person said it"),
      on: z.iso.date().nullable().describe("The one day to cancel, YYYY-MM-DD; null to cancel every day still to come"),
    }),
    async run({ meeting, on }) {
      const now = reads.now();
      const all = await reads.meetings(ctx);
      const live = (m: MeetingSeries) => m.cancelledAt === null && !seriesOver(m, now) && dayTimes(m, lastDay(m)).end.getTime() > now.getTime();
      const named = meetingsNamed(all.filter(live), meeting);
      const mine = named.filter((m) => m.mine);
      if (mine.length === 0) {
        if (named.length > 0) {
          return no(`"${named[0]!.title}" was set up by ${named[0]!.organiserName}, so only they can cancel it. This person can press ${CANT_COME} on it in My calendar, and ${named[0]!.organiserName} will see it.`, "Not theirs to cancel");
        }
        const theirs = all.filter((m) => m.mine && live(m)).map((m) => m.title);
        return no(`No meeting or class of this person's still to come is called "${meeting}".`, "No such meeting", theirs.length > 0 ? { theirs } : {});
      }
      if (mine.length > 1) {
        return no(`More than one of this person's meetings fits "${meeting}". Ask which.`, "Several meetings fit", {
          meetings: mine.map((m) => `${m.title}: ${cancelWhen(m, null)}`),
        });
      }
      const m = mine[0]!;
      // One held once is cancelled whole: "Cancel it".
      const day = m.weekdays.length === 0 ? null : on;
      if (m.weekdays.length === 0 && on !== null && on !== m.startsOn) return no(`"${m.title}" is held once, on ${dayInWords(m.startsOn)}, not on ${dayInWords(on)}.`, "Not one of its days");
      if (day !== null) {
        if (!meetingDays(m, day, day).includes(day)) return no(`"${m.title}" is not held on ${dayInWords(day)}. It is held ${cancelWhen(m, null).charAt(0).toLowerCase()}${cancelWhen(m, null).slice(1)}.`, "Not one of its days");
        if (dayCancelled(m, day) !== null) return no(`"${m.title}" on ${dayInWords(day)} is already cancelled.`, "Already cancelled");
        if (dayTimes(m, day).end.getTime() <= now.getTime()) return no(`"${m.title}" on ${dayInWords(day)} is over.`, "Over");
      }
      const proposal = { meetingId: m.id, title: m.title, on: day, when: cancelWhen(m, day) };
      const checked = CancelMeeting.safeParse(proposal);
      if (!checked.success) return no("This could not be put on a card.", "Nothing to propose");
      const invited = m.invited?.map((i) => i.label) ?? [];
      return {
        output: { waiting: CARD_WAITING, ...(invited.length > 0 ? { invites: invited } : {}) },
        line: `Card waiting: cancel ${m.title}${day ? ` on ${day}` : ""}`,
        card: { tool: CANCEL_MEETING_TOOL, title: cancelMeetingChange.title, proposal: checked.data, cannotUndo: true },
      };
    },
  };

  return [addToCalendar, cancelMeeting, myCalendar];
}
