/**
 * The server's half of the admin's cards for the session's calendar
 * (./setup-calendar.ts holds the pure half): each carried out by the
 * Calendar page's own action, under the admin's own sign-in in the school of
 * the address, so the database decides exactly as for the page.
 *
 * - A card that tells staff and families saves the day first, then sends the
 *   sentence it showed through the page's own "Tell staff and families"
 *   (announceCalendarChange), as the page does after a save. If the telling
 *   fails, the day stays saved and the summary says to tell them from the
 *   Calendar page. A card that told has no Undo.
 * - Otherwise a day added is taken off again, a day changed is changed back
 *   (a new row naming the one it replaces, as every change is), and a day
 *   taken off is put back as a new day like it, each unless it changed since.
 * - Saturdays are put back as they were, through the same page actions; the
 *   whole school's first Saturdays cannot be taken back (the card says so).
 * - A card is carried out only on what it showed: Saturdays or a day that
 *   changed since the card was made are refused. A card that tells tells only
 *   while the day is still in the next seven days, as the page asks.
 *
 * The actions and the reads are handed in, so the tests run without a database.
 */

import type { announceCalendarChange, removeCalendarDay, removeCalendarWeek, saveCalendarDay, saveCalendarWeek } from "@/app/actions/setup-calendar";
import { todayInIndia } from "@/lib/attendance/register";
import { asksToTell, inTellWindow, tellSentence } from "@/lib/calendar/announce";
import type { CalendarDay, Saturdays } from "@/lib/calendar/days";
import { readSessionCalendar } from "@/lib/calendar/read";
import { readData } from "@/lib/supabase/read-guard";
import type { ServerSupabase } from "../tools/context";
import type { ChangeRuntime, JsonObject } from "./carry-out";
import { runtime, SETUP_WORDS, str } from "./setup-run";
import { dayChange, DayRemove, DaySave, sameDay, SaturdaysSet, SETUP_CALENDAR_SUMMARIES, startsCalendar, type DaySnap } from "./setup-calendar";

export type SetupCalendarActions = {
  saveCalendarWeek: typeof saveCalendarWeek;
  removeCalendarWeek: typeof removeCalendarWeek;
  saveCalendarDay: typeof saveCalendarDay;
  removeCalendarDay: typeof removeCalendarDay;
  announceCalendarChange: typeof announceCalendarChange;
};

/** A session's calendar as it stands now, read under the admin's sign-in. */
export type CalendarNow = {
  school: Saturdays | null;
  classWeeks: { id: string; classLevelId: string; saturdays: Saturdays }[];
  days: readonly CalendarDay[];
};

export type SetupCalendarNow = {
  calendar(db: ServerSupabase, sessionId: string): Promise<CalendarNow>;
};

// Loaded when a card is carried out, as every page action is.
const calendar = () => import("@/app/actions/setup-calendar");
const REAL: SetupCalendarActions = {
  saveCalendarWeek: async (...a) => (await calendar()).saveCalendarWeek(...a),
  removeCalendarWeek: async (...a) => (await calendar()).removeCalendarWeek(...a),
  saveCalendarDay: async (...a) => (await calendar()).saveCalendarDay(...a),
  removeCalendarDay: async (...a) => (await calendar()).removeCalendarDay(...a),
  announceCalendarChange: async (...a) => (await calendar()).announceCalendarChange(...a),
};

export const REAL_CALENDAR_NOW: SetupCalendarNow = {
  async calendar(db, sessionId) {
    const session = readData(await db.from("academic_sessions").select("school_id").eq("id", sessionId).maybeSingle());
    if (!session) return { school: null, classWeeks: [], days: [] };
    const read = await readSessionCalendar(db, session.school_id, sessionId);
    return { school: read.calendar.saturdays, classWeeks: read.classWeeks, days: read.calendar.days };
  },
};

/** A day of the calendar as a card keeps it. */
const snapOf = (d: CalendarDay, classes: string | null): DaySnap => ({
  kind: d.kind,
  name: d.name,
  startsOn: d.startsOn,
  endsOn: d.endsOn,
  wholeSchool: d.wholeSchool,
  classIds: [...d.classLevelIds],
  classes: d.wholeSchool ? null : classes,
  marksDueOn: d.marksDueOn,
});
/** The page's form for a day, from what a card keeps. */
const formOf = (d: DaySnap, sessionId: string, replaces: string | null) => ({
  sessionId,
  replaces,
  kind: d.kind,
  name: d.name,
  startsOn: d.startsOn,
  endsOn: d.endsOn,
  wholeSchool: d.wholeSchool,
  classLevelIds: d.wholeSchool ? [] : d.classIds,
  marksDueOn: d.marksDueOn ?? "",
});
const asSnap = (v: unknown): DaySnap | null => {
  const d = v as Partial<DaySnap> | null | undefined;
  return d && typeof d.kind === "string" && typeof d.name === "string" && typeof d.startsOn === "string" && typeof d.endsOn === "string" && typeof d.wholeSchool === "boolean" && Array.isArray(d.classIds) ? (d as DaySnap) : null;
};

const TOLD_NO_UNDO = "Staff and families were told, so this can't be undone from here.";

export function setupCalendarRuntimes(actions: SetupCalendarActions = REAL, now: SetupCalendarNow = REAL_CALENDAR_NOW, today: () => string = todayInIndia): Record<string, ChangeRuntime> {
  /** The Saturdays a card sets, as they stand now: the school's, or the Class's own (null when it follows the school's). */
  async function saturdaysNow(db: ServerSupabase, sessionId: string, classId: string | null) {
    const c = await now.calendar(db, sessionId);
    const own = classId === null ? null : (c.classWeeks.find((w) => w.classLevelId === classId) ?? null);
    return { value: classId === null ? c.school : (own?.saturdays ?? null), weekId: own?.id ?? null };
  }

  /** Sends the sentence a card showed; "told", or the page's refusal in words. */
  async function tell(slug: string, dayId: string | undefined, what: string): Promise<string> {
    if (!dayId) return "Rahat can't find the day it saved";
    const r = await actions.announceCalendarChange(slug, { dayId, what });
    return r.ok ? "told" : r.error;
  }

  return {
    set_saturdays: runtime(
      SaturdaysSet,
      "Those Saturdays are not right.",
      async (s, ctx) => ({
        done: s.to === null ? await actions.removeCalendarWeek(ctx.slug, s.weekId!) : await actions.saveCalendarWeek(ctx.slug, { sessionId: s.sessionId, classLevelId: s.classId, saturdays: s.to }),
        before: { saturdays: s.from },
        after: () => ({ sessionId: s.sessionId, classId: s.classId, from: s.from, to: s.to, starts: startsCalendar(s) }),
      }),
      SETUP_CALENDAR_SUMMARIES.saturdays,
      async (c, ctx) => {
        const u = c.undoWith ?? {};
        const sessionId = str(u.sessionId);
        const classId = u.classId === null ? null : (str(u.classId) ?? undefined);
        const from = (u.from ?? null) as Saturdays | null;
        const to = (u.to ?? null) as Saturdays | null;
        if (!sessionId || classId === undefined || u.starts === true) return { ok: false, words: u.starts === true ? "The whole school's first Saturdays start the calendar, so they can't be undone from here." : SETUP_WORDS.lost };
        const at = await saturdaysNow(ctx.db, sessionId, classId);
        if (at.value !== to) return { ok: true, outcome: "changed_since" };
        const back =
          from === null
            ? at.weekId
              ? await actions.removeCalendarWeek(ctx.slug, at.weekId)
              : { ok: false as const, error: SETUP_WORDS.lost }
            : await actions.saveCalendarWeek(ctx.slug, { sessionId, classLevelId: classId, saturdays: from });
        return back.ok ? { ok: true, outcome: "undone" } : { ok: false, words: back.error };
      },
      // As the card found them; a Class following the school's again still has the week the card takes back.
      async (s, ctx) => {
        const at = await saturdaysNow(ctx.db, s.sessionId, s.classId);
        return at.value === s.from && (s.to !== null || at.weekId === s.weekId);
      },
    ),

    save_calendar_day: {
      async carryOut(final, ctx) {
        const parsed = DaySave.safeParse(final);
        if (!parsed.success) return { ok: false, reason: "not_valid", words: "That day is not one the Calendar page would save." };
        const d = parsed.data;
        // A change only of the day the card showed, as it showed it.
        if (d.replaces) {
          const found = (await now.calendar(ctx.db, d.sessionId)).days.find((x) => x.id === d.replaces);
          if (!found || !sameDay(snapOf(found, d.before!.classes), d.before!)) return { ok: false, reason: "changed_since", words: SETUP_WORDS.changedSince };
        }
        const done = await actions.saveCalendarDay(ctx.slug, formOf(d, d.sessionId, d.replaces));
        if (!done.ok) return { ok: false, reason: "refused", words: SETUP_WORDS.refused(done.error) };
        // Told only while it is still in the next seven days, as the page asks: an edit may have moved it further off.
        const outcome = d.tell && asksToTell(dayChange(d), today()) ? await tell(ctx.slug, done.id, tellSentence(dayChange(d))) : "not_told";
        const snap: DaySnap = { kind: d.kind, name: d.name, startsOn: d.startsOn, endsOn: d.endsOn, wholeSchool: d.wholeSchool, classIds: d.classIds, classes: d.classes, marksDueOn: d.marksDueOn };
        const after: JsonObject = { sessionId: d.sessionId, dayId: done.id ?? null, day: snap, before: d.before, replaced: d.replaces, told: outcome === "told" };
        return { ok: true, summary: SETUP_CALENDAR_SUMMARIES.saveDay(d, outcome), before: d.before, after, undoWith: after };
      },
      async undo(c, ctx) {
        const u = c.undoWith ?? {};
        if (u.told === true) return { ok: false, words: TOLD_NO_UNDO };
        const sessionId = str(u.sessionId);
        const dayId = str(u.dayId);
        const day = asSnap(u.day);
        const before = u.before === null ? null : (asSnap(u.before) ?? undefined);
        if (!sessionId || !dayId || !day || before === undefined) return { ok: false, words: SETUP_WORDS.lost };
        const found = (await now.calendar(ctx.db, sessionId)).days.find((x) => x.id === dayId);
        if (!found || !sameDay(snapOf(found, day.classes), day)) return { ok: true, outcome: "changed_since" };
        const back = before === null ? await actions.removeCalendarDay(ctx.slug, dayId) : await actions.saveCalendarDay(ctx.slug, formOf(before, sessionId, dayId));
        return back.ok ? { ok: true, outcome: "undone" } : { ok: false, words: back.error };
      },
    },

    remove_calendar_day: {
      async carryOut(final, ctx) {
        const parsed = DayRemove.safeParse(final);
        if (!parsed.success) return { ok: false, reason: "not_valid", words: "That is not a day on the calendar." };
        const d = parsed.data;
        const found = (await now.calendar(ctx.db, d.sessionId)).days.find((x) => x.id === d.dayId);
        if (!found || !sameDay(snapOf(found, d.day.classes), d.day)) return { ok: false, reason: "changed_since", words: SETUP_WORDS.changedSince };
        const done = await actions.removeCalendarDay(ctx.slug, d.dayId);
        if (!done.ok) return { ok: false, reason: "refused", words: SETUP_WORDS.refused(done.error) };
        const outcome = d.tell && inTellWindow(d.day, today()) ? await tell(ctx.slug, d.dayId, tellSentence({ change: "removed", day: { kind: d.day.kind, name: d.day.name.trim(), startsOn: d.day.startsOn, endsOn: d.day.endsOn, classes: d.day.classes } })) : "not_told";
        const after: JsonObject = { sessionId: d.sessionId, dayId: d.dayId, day: d.day, removed: true, told: outcome === "told" };
        return { ok: true, summary: SETUP_CALENDAR_SUMMARIES.removeDay(d, outcome), before: { day: d.day }, after, undoWith: after };
      },
      async undo(c, ctx) {
        const u = c.undoWith ?? {};
        if (u.told === true) return { ok: false, words: TOLD_NO_UNDO };
        const sessionId = str(u.sessionId);
        const day = asSnap(u.day);
        if (!sessionId || !day) return { ok: false, words: SETUP_WORDS.lost };
        // Put back as a new day like it, unless one like it is on the calendar again.
        if ((await now.calendar(ctx.db, sessionId)).days.some((x) => sameDay(snapOf(x, day.classes), day))) return { ok: true, outcome: "changed_since" };
        const back = await actions.saveCalendarDay(ctx.slug, formOf(day, sessionId, null));
        return back.ok ? { ok: true, outcome: "undone" } : { ok: false, words: back.error };
      },
    },
  };
}
