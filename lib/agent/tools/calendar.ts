/**
 * The school calendar, for every member of staff: what is on between two
 * dates (holidays and breaks, working days, exam weeks, PTMs, events, and
 * which Classes each is for) and which of those dates the school is closed,
 * and why ("Diwali break", "Second Saturday"). It reads what the School
 * calendar page reads (lib/calendar/read.ts) and decides each day by the
 * same rule the registers and the bell use (lib/calendar/days.ts), under the
 * person's own sign-in.
 *
 * The reads are handed in, so the tests run without a database.
 */

import { z } from "zod";
import { addDays, daysBetween, schoolDayIn, type DatedCalendar } from "@/lib/calendar/days";
import { readSchoolCalendars } from "@/lib/calendar/read";
import { closedWhy, KIND_LABEL } from "@/lib/calendar/words";
import { readData } from "@/lib/supabase/read-guard";
import type { ServerSupabase, StaffToolContext } from "./context";
import type { AnyRahatTool, RahatTool } from "./shape";

/** The longest stretch one call reads: about two months. */
export const CALENDAR_SPAN = 62;

export type CalendarReads = {
  calendars(db: ServerSupabase, schoolId: string): Promise<DatedCalendar[]>;
  classNames(db: ServerSupabase, schoolId: string): Promise<Map<string, string>>;
};

async function readClassNames(db: ServerSupabase, schoolId: string): Promise<Map<string, string>> {
  const rows = readData(await db.from("class_levels").select("id, name").eq("school_id", schoolId)) ?? [];
  return new Map(rows.map((r) => [r.id, r.name]));
}

const REAL: CalendarReads = { calendars: readSchoolCalendars, classNames: readClassNames };

const DATE = z.iso.date().describe("A date, YYYY-MM-DD");

export function calendarTools(ctx: StaffToolContext, reads: CalendarReads = REAL): AnyRahatTool[] {
  const schoolCalendar: RahatTool<{ from: string; to: string }> = {
    name: "school_calendar",
    does: "read",
    description: `The school calendar between two dates, at most ${CALENDAR_SPAN} days apart: its holidays and breaks, working days, exam weeks, PTMs and events, with the Classes each is for, and the days the whole school is closed, with why. Sundays are closed and not listed.`,
    input: z.object({ from: DATE, to: DATE }),
    async run({ from, to }) {
      if (to < from) return { output: { notRead: "The second date comes before the first." }, line: "Dates the wrong way round" };
      if (daysBetween(from, to) > CALENDAR_SPAN) return { output: { notRead: `Ask for at most ${CALENDAR_SPAN} days at a time.` }, line: "Too many days" };

      const [calendars, classNames] = await Promise.all([reads.calendars(ctx.db, ctx.schoolId), reads.classNames(ctx.db, ctx.schoolId)]);
      const seen = new Set<string>();
      const entries = [];
      for (const { calendar } of calendars) {
        for (const day of calendar.days) {
          if (day.endsOn < from || day.startsOn > to || seen.has(day.id)) continue;
          seen.add(day.id);
          entries.push({
            kind: KIND_LABEL[day.kind],
            name: day.name,
            from: day.startsOn,
            to: day.endsOn,
            for: day.wholeSchool ? "the whole school" : day.classLevelIds.map((id) => classNames.get(id) ?? "a Class").join(", "),
          });
        }
      }
      entries.sort((a, b) => a.from.localeCompare(b.from));

      const closed: { date: string; why: string }[] = [];
      let unknown = false;
      for (let d = from; d <= to; d = addDays(d, 1)) {
        const answer = schoolDayIn(calendars, d, null);
        if (answer.why === "no_calendar") unknown = true;
        const why = closedWhy(answer);
        if (why && answer.why !== "sunday") closed.push({ date: d, why });
      }
      return {
        output: {
          from,
          to,
          entries,
          closedDays: closed,
          ...(unknown ? { note: "The school has no calendar for some of these dates, so only Sundays are known to be closed then." } : {}),
        },
        line: `${entries.length} on the calendar, ${closed.length} closed ${closed.length === 1 ? "day" : "days"}`,
      };
    },
  };
  return [schoolCalendar];
}
