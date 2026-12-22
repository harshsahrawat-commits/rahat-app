// The leave year School set-up > Leave shows (D-4, audit F-278 part 1). The
// database works out the dates, the short year's share, the rule in force and
// the change waiting (leave_year_of(), tested on a real database in
// supabase/rls.integration.test.ts, "staff leave"); readLeaveYear() only
// passes them on, with the session's name. The second half of this file is a
// SOURCE SCAN (vitest here has no DOM, as app/[school]/surviving-screens.test.ts
// explains) holding the page and its form to the calls the checks name.

import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createMockSupabase, type CallRecord } from "@/lib/test-utils/supabase-mock";
import { readLeaveHolidays, readLeaveYear } from "./read";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const SCHOOL = "school-1";

type YearRow = {
  starts_on: string;
  ends_on: string;
  share: number;
  starts_month: number | null;
  next_from: string | null;
  next_month: number | null;
};
const NONE = { starts_month: null, next_from: null, next_month: null };

/** leave_year_of() as the database would answer it for each day asked. */
function yearsBy(byDay: Record<string, YearRow>) {
  return (chain: CallRecord[]) => {
    const day = (chain[0]!.args[0] as { p_day: string }).p_day;
    return { data: [byDay[day]] };
  };
}

function code(file: string): string {
  return readFileSync(path.join(ROOT, file), "utf8")
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, "")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\/\/[^\n]*/g, "");
}

describe("the leave year School set-up > Leave shows", () => {
  it("a school that sets nothing shows its academic session, by name, with no change waiting", async () => {
    const supabase = createMockSupabase({
      responses: {
        "rpc.leave_year_of": { data: [{ starts_on: "2026-04-01", ends_on: "2027-03-31", share: 1, ...NONE }] },
        "academic_sessions.select": { data: [{ name: "2026-27", starts_on: "2026-04-01" }] },
      },
    });
    expect(await readLeaveYear(supabase as never, SCHOOL, "2026-12-09")).toEqual({
      startsOn: "2026-04-01",
      endsOn: "2027-03-31",
      session: "2026-27",
      hasSessions: true,
      short: false,
      month: null,
      waiting: [],
    });
  });

  it("once Mrs Rao (admin) sets January after leave was counted, this leave year stays and January waits for 1 April 2027, a short year of nine months", async () => {
    const supabase = createMockSupabase({
      responses: {
        "rpc.leave_year_of": yearsBy({
          "2026-12-09": { starts_on: "2026-04-01", ends_on: "2027-03-31", share: 1, starts_month: null, next_from: "2027-04-01", next_month: 1 },
          "2027-04-01": { starts_on: "2027-04-01", ends_on: "2027-12-31", share: 0.75, ...NONE, starts_month: 1 },
        }),
        "academic_sessions.select": { data: [{ name: "2026-27", starts_on: "2026-04-01" }] },
      },
    });
    expect(await readLeaveYear(supabase as never, SCHOOL, "2026-12-09")).toEqual({
      startsOn: "2026-04-01",
      endsOn: "2027-03-31",
      session: "2026-27",
      hasSessions: true,
      short: false,
      month: null,
      waiting: [{ fromDay: "2027-04-01", month: 1, endsOn: "2027-12-31", share: 0.75 }],
    });
  });

  it("with January kept for 1 April 2027, because leave is counted in that short year, and Academic session saved after it for 1 January 2028, the page reads both changes, the later one last", async () => {
    const supabase = createMockSupabase({
      responses: {
        "rpc.leave_year_of": yearsBy({
          "2026-12-12": { starts_on: "2026-04-01", ends_on: "2027-03-31", share: 1, starts_month: null, next_from: "2027-04-01", next_month: 1 },
          "2027-04-01": { starts_on: "2027-04-01", ends_on: "2027-12-31", share: 0.75, starts_month: 1, next_from: "2028-01-01", next_month: null },
          "2028-01-01": { starts_on: "2028-01-01", ends_on: "2028-03-31", share: 0.25, ...NONE },
        }),
        "academic_sessions.select": { data: [{ name: "2026-27", starts_on: "2026-04-01" }] },
      },
    });
    expect((await readLeaveYear(supabase as never, SCHOOL, "2026-12-12")).waiting).toEqual([
      { fromDay: "2027-04-01", month: 1, endsOn: "2027-12-31", share: 0.75 },
      { fromDay: "2028-01-01", month: null, endsOn: "2028-03-31", share: 0.25 },
    ]);
  });

  it("in that short year the page says January holds and the year is short, and asks for no session name", async () => {
    const supabase = createMockSupabase({
      responses: {
        "rpc.leave_year_of": { data: [{ starts_on: "2027-04-01", ends_on: "2027-12-31", share: 0.75, ...NONE, starts_month: 1 }] },
      },
    });
    expect(await readLeaveYear(supabase as never, SCHOOL, "2027-06-01")).toMatchObject({
      startsOn: "2027-04-01",
      endsOn: "2027-12-31",
      session: null,
      short: true,
      month: 1,
      waiting: [],
    });
    expect(supabase.callsFor("academic_sessions")).toEqual([]);
  });

  it("a failed read is an error, never an empty leave year", async () => {
    const supabase = createMockSupabase({
      responses: { "rpc.leave_year_of": { error: { message: "down" } } },
    });
    await expect(readLeaveYear(supabase as never, SCHOOL, "2026-12-09")).rejects.toThrow();
  });
});

describe("Mrs Rao (admin) sets the leave year and the long leave on School set-up > Leave", () => {
  it("the page reads the leave year and the school's settings, and hands the form the last month waiting, or the one holding, and the school's own plan length", () => {
    const page = code("app/[school]/admin/leave/page.tsx");
    expect(page).toMatch(/readLeaveYear\(supabase, found\.id, today\)/);
    expect(page).toMatch(/readSchoolSettings\(supabase, found\.id\)/);
    expect(page).toMatch(/const \{ yearLine, waitingLines, formMonth \} = leaveYearLines\(year, copy, \(d\) => dayInWords\(d\) \?\? d\);/);
    expect(page).toMatch(
      /<LeaveYearSettings\s+school=\{found\.slug\}\s+terms=\{terms\}\s+month=\{formMonth\}\s+planDays=\{settings\.longLeavePlanDays === DEFAULT_SETTINGS\.longLeavePlanDays \? null : settings\.longLeavePlanDays\}\s+holidays=\{[^}]*\}\s*\/>/,
    );
  });

  it("Save sends the month chosen to setLeaveYear and the days typed to saveLongLeavePlanDays", () => {
    const form = code("app/[school]/admin/leave/LeaveYearSettings.tsx");
    expect(form).toMatch(/setLeaveYear\(school, begins\)/);
    expect(form).toMatch(/saveLongLeavePlanDays\(school, days\)/);
  });
});

describe("whether the holidays inside one leave count, as School set-up > Leave shows it", () => {
  it("a school that sets nothing does not count them, with no change waiting", async () => {
    const supabase = createMockSupabase({
      responses: { "rpc.leave_holidays_of": { data: [{ counts: false, next_from: null, next_counts: null }] } },
    });
    expect(await readLeaveHolidays(supabase as never, SCHOOL, "2026-12-09")).toEqual({ counts: false, waiting: [] });
    expect(supabase.callsFor("rpc.leave_holidays_of").map((c) => c.args[0])).toEqual([{ p_school: SCHOOL, p_day: "2026-12-09" }]);
  });

  it("once Mrs Rao (admin) turns it on after leave was counted, it waits for the next leave year, from 1 April 2027", async () => {
    const supabase = createMockSupabase({
      responses: { "rpc.leave_holidays_of": { data: [{ counts: false, next_from: "2027-04-01", next_counts: true }] } },
    });
    expect(await readLeaveHolidays(supabase as never, SCHOOL, "2026-12-09")).toEqual({
      counts: false,
      waiting: [{ fromDay: "2027-04-01", counts: true }],
    });
  });

  it("when she turns it off again after leave was counted in the next leave year too, both changes wait, the one she made last after the other", async () => {
    const supabase = createMockSupabase({
      responses: {
        "rpc.leave_holidays_of": {
          data: [
            { counts: false, next_from: "2027-04-01", next_counts: true },
            { counts: false, next_from: "2028-04-01", next_counts: false },
          ],
        },
      },
    });
    expect(await readLeaveHolidays(supabase as never, SCHOOL, "2026-12-09")).toEqual({
      counts: false,
      waiting: [
        { fromDay: "2027-04-01", counts: true },
        { fromDay: "2028-04-01", counts: false },
      ],
    });
  });

  it("a failed read is an error, never 'not counted'", async () => {
    const supabase = createMockSupabase({ responses: { "rpc.leave_holidays_of": { error: { message: "down" } } } });
    await expect(readLeaveHolidays(supabase as never, SCHOOL, "2026-12-09")).rejects.toThrow();
  });

  it("the page reads it for today and hands the form the choice she made last, waiting or holding; Save sends it to setLeaveHolidays", () => {
    const page = code("app/[school]/admin/leave/page.tsx");
    expect(page).toMatch(/readLeaveHolidays\(supabase, found\.id, today\)/);
    expect(page).toMatch(/holidays=\{holidays\.waiting\.at\(-1\)\?\.counts \?\? holidays\.counts\}/);
    const form = code("app/[school]/admin/leave/LeaveYearSettings.tsx");
    expect(form).toMatch(/setLeaveHolidays\(school, counted\)/);
  });
});
