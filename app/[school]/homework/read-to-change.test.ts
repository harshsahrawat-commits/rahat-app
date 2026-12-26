/**
 * Who may open one piece of homework to change it, and which pieces the
 * Homework page shows. The database refuses the change itself
 * (homework_to_change(), proven in supabase/rls.integration.test.ts); here:
 * that somebody who may only read a piece is not given its form, that a class
 * closed since still opens under its name, and how far back the page looks.
 *
 * The stand-in below holds a few rows and keeps to the filters the reads ask
 * for, so a filter left out shows as a row too many.
 */

import { describe, expect, it } from "vitest";
import type { DatedCalendar } from "@/lib/calendar/days";
import type { StaffActor } from "@/lib/school/staff-actor";
import { createMockSupabase, type CallRecord } from "@/lib/test-utils/supabase-mock";
import { readHomework, readHomeworkToChange } from "./read";

const SUNRISE = "school-sunrise";
const YEAR = { id: "2026-27", school_id: SUNRISE, starts_on: "2026-04-01", ends_on: "2027-03-31" };
const TODAY = "2027-01-06";
const calendars: DatedCalendar[] = [{ startsOn: YEAR.starts_on, endsOn: YEAR.ends_on, calendar: { saturdays: null, classSaturdays: new Map(), days: [] } }];

const group = (id: string, subject: string, closedOn: string | null) => ({ id, school_id: SUNRISE, name: null, kind: "section", subject_id: subject, session_id: YEAR.id, closed_on: closedOn });
const homework = (id: string, groupId: string, dueOn: string, schoolId = SUNRISE) => ({
  id,
  school_id: schoolId,
  teaching_group_id: groupId,
  body: "Write page 12 again",
  due_on: dueOn,
  set_by: "staff-rao",
  created_at: "2027-01-04T09:00:00Z",
  changed_at: null,
  setter: { full_name: "Mrs Rao" },
  files: [],
});

const ROWS: Record<string, Record<string, unknown>[]> = {
  academic_sessions: [YEAR],
  class_levels: [{ id: "class-4", school_id: SUNRISE, name: "Class 4", short_name: "4", sort_order: 4 }],
  sections: [{ id: "4-a", school_id: SUNRISE, name: "A", class_level_id: "class-4" }],
  subjects: [
    { id: "hindi", school_id: SUNRISE, name: "Hindi" },
    { id: "music", school_id: SUNRISE, name: "Music" },
  ],
  teaching_groups: [group("hindi-4a", "hindi", null), group("music-4a", "music", "2027-01-05")],
  teaching_group_sections: [
    { teaching_group_id: "hindi-4a", school_id: SUNRISE, section_id: "4-a" },
    { teaching_group_id: "music-4a", school_id: SUNRISE, section_id: "4-a" },
  ],
  homework: [
    homework("due-today", "hindi-4a", "2027-01-06"),
    homework("thirty-days-ago", "hindi-4a", "2026-12-07"),
    homework("thirty-one-days-ago", "hindi-4a", "2026-12-06"),
    homework("closed-class", "music-4a", "2027-01-07"),
    homework("other-school", "hindi-4a", "2027-01-07", "school-other"),
  ],
};

/** The rows a read's own filters leave. */
function kept(table: string, chain: CallRecord[]): Record<string, unknown>[] {
  return ROWS[table]!.filter((row) =>
    chain.every(({ method, args: [column, value] }) => {
      const cell = row[column as string];
      if (method === "eq") return cell === value;
      if (method === "in") return (value as unknown[]).includes(cell);
      if (method === "gte") return String(cell) >= String(value);
      return true;
    }),
  );
}

/** A person at Sunrise whose own classes today, as groups_i_set_homework() answers, are these. Row rules let all of them read the pieces. */
function person(role: string, setsFor: string[]): StaffActor {
  const supabase = createMockSupabase({
    responses: {
      ...Object.fromEntries(
        Object.keys(ROWS).map((table) => [
          `${table}.select`,
          (chain: CallRecord[]) => {
            const rows = kept(table, chain);
            return { data: chain.some((c) => c.method === "maybeSingle") ? (rows[0] ?? null) : rows };
          },
        ]),
      ),
      "rpc.groups_i_set_homework": { data: setsFor },
    },
  });
  return { supabase, schoolId: SUNRISE, slug: "sunrise", staffId: `staff-${role}`, role, fullName: "Someone", codes: [] } as unknown as StaffActor;
}
const open = (who: StaffActor, id: string) => readHomeworkToChange(who, id, calendars, TODAY);

describe("Who may open a piece of homework to change it", () => {
  it("Mrs Rao (teacher; Hindi, 4-A) opens the homework of her own class", async () => {
    expect(await open(person("teacher", ["hindi-4a"]), "due-today")).toMatchObject({
      piece: { id: "due-today", title: "Hindi, 4-A", body: "Write page 12 again", dueOn: "2027-01-06" },
      of: { id: "hindi-4a", label: "Hindi, 4-A" },
    });
  });

  it("the admin, who teaches no class, opens it too", async () => {
    expect(await open(person("admin", []), "due-today")).toMatchObject({ of: { label: "Hindi, 4-A" } });
  });

  it("Mr Khan (teacher; Class teacher of 4-A, Maths), who may only read Hindi's homework, is given no page to change it, nor is the principal", async () => {
    expect(await open(person("teacher", ["maths-4a"]), "due-today")).toBeNull();
    expect(await open(person("principal", []), "due-today")).toBeNull();
  });

  it("a piece of another school does not open at this school's address, even for the admin", async () => {
    expect(await open(person("admin", []), "other-school")).toBeNull();
  });

  it("the homework of a class the admin has closed since still opens, under the class's name", async () => {
    expect(await open(person("admin", []), "closed-class")).toMatchObject({ of: { id: "music-4a", label: "Music, 4-A" } });
  });
});

describe("The homework the Homework page shows", () => {
  it("on 6 January, what was due on 7 December, 30 days back, is still there, and what was due the day before that is gone", async () => {
    const shown = await readHomework(person("teacher", ["hindi-4a"]), [{ id: "hindi-4a", label: "Hindi, 4-A" }], TODAY);
    expect(shown.map((p) => p.id)).toEqual(["thirty-days-ago", "due-today"]);
  });
});
