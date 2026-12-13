import { describe, expect, it } from "vitest";
import { createMockSupabase, type CallRecord, type MockResponses } from "@/lib/test-utils/supabase-mock";
import { readRecheckCards } from "./recheck-read";

/**
 * The cards for whoever arranges cover (docs/recheck.md), read with Supabase
 * mocked: which open cards are shown, and the words each cover is put in.
 * Who may read a card is the database's rule, proven in the tenant-isolation
 * suite; here, the cards the clock has not yet withdrawn are left out as
 * recheck_covers() would withdraw them.
 */

const SCHOOL = "00000000-0000-4000-8000-000000000001";
const TODAY = "2026-11-23";
const FRIDAY = "2026-11-27";

const has = (chain: CallRecord[], method: string, column: string) => chain.some((c) => c.method === method && c.args[0] === column);

const DATA: MockResponses = {
  "recheck_cards.select": {
    data: [
      { id: "c1", substitution_id: "s1", step: "call_off", on_date: FRIDAY, raised_at: "2026-11-23T04:30:00+00:00" },
      { id: "c2", substitution_id: "s2", step: "call_off", on_date: FRIDAY, raised_at: "2026-11-23T04:30:00+00:00" },
      { id: "c3", substitution_id: "s3", step: "put_back", on_date: FRIDAY, raised_at: "2026-11-22T19:00:00+00:00" },
      { id: "c4", substitution_id: "s4", step: "put_back", on_date: FRIDAY, raised_at: "2026-11-23T04:30:00+00:00" },
      { id: "c5", substitution_id: "s5", step: "call_off", on_date: TODAY, raised_at: "2026-11-23T02:00:00+00:00" },
      { id: "c6", substitution_id: "s6", step: "put_back", on_date: FRIDAY, raised_at: "2026-11-23T04:30:00+00:00" },
      { id: "c7", substitution_id: "s7", step: "put_back", on_date: TODAY, raised_at: "2026-11-23T01:00:00+00:00" },
      { id: "c8", substitution_id: "s8", step: "put_back", on_date: FRIDAY, raised_at: "2026-11-23T04:30:00+00:00" },
      { id: "c9", substitution_id: "s9", step: "put_back", on_date: FRIDAY, raised_at: "2026-11-23T04:30:00+00:00" },
      { id: "c10", substitution_id: "s10", step: "put_back", on_date: FRIDAY, raised_at: "2026-11-23T04:30:00+00:00" },
    ],
  },
  // The cards' covers, and separately every cover on their lessons: s1 itself stands on l1; someone covers l4 now; l3
  // had a cover before s3, called off before s3 was arranged; l8 had one arranged after s8 was called off, then dropped.
  "substitutions.select": (chain) =>
    has(chain, "in", "lesson_id")
      ? {
          data: [
            { id: "s1", lesson_id: "l1", on_date: FRIDAY, confirmed_at: "2026-11-20T05:00:00+00:00", cancelled_at: null },
            { id: "x4", lesson_id: "l4", on_date: FRIDAY, confirmed_at: "2026-11-23T06:00:00+00:00", cancelled_at: null },
            { id: "x3", lesson_id: "l3", on_date: FRIDAY, confirmed_at: "2026-11-19T05:00:00+00:00", cancelled_at: "2026-11-19T06:00:00+00:00" },
            { id: "s3", lesson_id: "l3", on_date: FRIDAY, confirmed_at: "2026-11-20T05:00:00+00:00", cancelled_at: "2026-11-23T05:00:00+00:00" },
            { id: "s8", lesson_id: "l8", on_date: FRIDAY, confirmed_at: "2026-11-20T05:00:00+00:00", cancelled_at: "2026-11-23T05:00:00+00:00" },
            { id: "x8", lesson_id: "l8", on_date: FRIDAY, confirmed_at: "2026-11-23T05:30:00+00:00", cancelled_at: "2026-11-23T05:40:00+00:00" },
            { id: "s9", lesson_id: "l9", on_date: FRIDAY, confirmed_at: "2026-11-20T05:00:00+00:00", cancelled_at: "2026-11-23T05:00:00+00:00" },
            { id: "s10", lesson_id: "l10", on_date: FRIDAY, confirmed_at: "2026-11-20T05:00:00+00:00", cancelled_at: "2026-11-23T05:00:00+00:00" },
          ],
        }
      : {
          data: [
            { id: "s1", lesson_id: "l1", on_date: FRIDAY, staff_id: "rao", absence_id: "a1", cancelled_at: null },
            { id: "s2", lesson_id: "l2", on_date: FRIDAY, staff_id: "rao", absence_id: "a1", cancelled_at: "2026-11-23T05:00:00+00:00" },
            { id: "s3", lesson_id: "l3", on_date: FRIDAY, staff_id: "das", absence_id: "a1", cancelled_at: "2026-11-23T05:00:00+00:00" },
            { id: "s4", lesson_id: "l4", on_date: FRIDAY, staff_id: "das", absence_id: "a1", cancelled_at: "2026-11-23T05:00:00+00:00" },
            { id: "s5", lesson_id: "l5", on_date: TODAY, staff_id: "rao", absence_id: "a1", cancelled_at: null },
            { id: "s6", lesson_id: "l6", on_date: FRIDAY, staff_id: "das", absence_id: "a6", cancelled_at: "2026-11-23T05:00:00+00:00" },
            { id: "s7", lesson_id: "l7", on_date: TODAY, staff_id: "das", absence_id: "a1", cancelled_at: "2026-11-23T01:30:00+00:00" },
            { id: "s8", lesson_id: "l8", on_date: FRIDAY, staff_id: "das", absence_id: "a1", cancelled_at: "2026-11-23T05:00:00+00:00" },
            { id: "s9", lesson_id: "l9", on_date: FRIDAY, staff_id: "das", absence_id: "a1", cancelled_at: "2026-11-23T05:00:00+00:00" },
            { id: "s10", lesson_id: "l10", on_date: FRIDAY, staff_id: "das", absence_id: "a1", cancelled_at: "2026-11-23T05:00:00+00:00" },
          ],
        },
  "staff_absences.select": {
    data: [
      { id: "a1", staff_id: "mehta", withdrawn_at: null },
      { id: "a6", staff_id: "mehta", withdrawn_at: "2026-11-23T06:00:00+00:00" },
    ],
  },
  // Today's lessons are Monday's (1), the rest Friday's (5). l9 ended on Wednesday, before Friday's lesson. l10, not yet
  // taught, was given to Mrs Kapoor after s10 was called off, so Mr Mehta's absence no longer stands under it.
  "lessons.select": {
    data: ["l1", "l2", "l3", "l4", "l5", "l6", "l7", "l8", "l9", "l10"].map((id) => ({
      id,
      period_id: id === "l5" || id === "l7" ? "p1" : "p4",
      teaching_group_id: "maths4a",
      staff_id: id === "l10" ? "kapoor" : "mehta",
      weekday: id === "l5" || id === "l7" ? 1 : 5,
      valid_from: "2026-04-01",
      valid_to: id === "l9" ? "2026-11-25" : null,
    })),
  },
  "timetable_periods.select": {
    data: [
      { id: "p1", name: "Period 1", starts_at: "08:00:00", ends_at: "08:40:00" },
      { id: "p4", name: "Period 4", starts_at: "10:40:00", ends_at: "11:20:00" },
    ],
  },
  "teaching_groups.select": { data: [{ id: "maths4a", kind: "whole_section", name: null, subject_id: "maths", closed_on: null }] },
  "teaching_group_sections.select": { data: [{ teaching_group_id: "maths4a", section_id: "4a" }] },
  "sections.select": { data: [{ id: "4a", name: "A", class_level_id: "c4" }] },
  "class_levels.select": { data: [{ id: "c4", name: "Class 4", short_name: "4" }] },
  "subjects.select": { data: [{ id: "maths", name: "Maths" }] },
  "staff.select": {
    data: [
      { id: "rao", full_name: "Ms Rao", email: null },
      { id: "das", full_name: "Mr Das", email: null },
      { id: "mehta", full_name: "Mr Mehta", email: null },
    ],
  },
};

const actor = (responses: MockResponses) => ({ supabase: createMockSupabase({ user: { id: "u" }, responses }) as never, schoolId: SCHOOL });

describe("readRecheckCards", () => {
  it("reads nothing more when no card is open, as for most people", async () => {
    const a = actor({ "recheck_cards.select": { data: [] } });
    expect(await readRecheckCards(a, TODAY, "09:00")).toEqual([]);
  });

  it("shows the open cards still true, each cover in words, and leaves out those the clock will withdraw", async () => {
    const shown = await readRecheckCards(actor(DATA), TODAY, "07:30");
    // c2: the cover was called off another way. c4: someone covers the lesson again. c6: the teacher is back. c8: the
    // in-charge arranged another cover since, and dropped it. c9: the lesson is no longer taught on Friday. c10: the
    // lesson has another teacher now.
    expect(shown.map((c) => c.id)).toEqual(["c1", "c3", "c5", "c7"]);
    expect(shown[0]).toEqual({
      id: "c1",
      step: "call_off",
      onDate: FRIDAY,
      raisedOn: TODAY,
      substitute: "Ms Rao",
      teacher: "Mr Mehta",
      period: "Period 4",
      lesson: expect.stringContaining("Maths"),
      sections: [expect.any(String)],
      // An absence stands behind it: Mr Mehta is away, not gone (L6b).
      teacherLeft: false,
    });
    // Raised at 00:30 in India on the 23rd, after midnight UTC's 22nd.
    expect(shown[1]).toMatchObject({ step: "put_back", raisedOn: TODAY, substitute: "Mr Das" });
  });

  it("says Mr Das's Put back stands in for a teacher who has left when its substitution has no absence behind it, and Ms Rao's Call off for one who is away", async () => {
    const left: MockResponses = {
      ...DATA,
      "substitutions.select": (chain) => {
        const base = (DATA["substitutions.select"] as (c: CallRecord[]) => { data: Record<string, unknown>[] })(chain);
        return { data: base.data.map((s) => (s.id === "s3" && "absence_id" in s ? { ...s, absence_id: null } : s)) };
      },
    };
    const shown = await readRecheckCards(actor(left), TODAY, "07:30");
    expect(shown.map((c) => [c.id, c.teacherLeft])).toEqual([
      ["c1", false],
      ["c3", true],
      ["c5", false],
      ["c7", false],
    ]);
  });

  it("leaves out a Call off once its period is over, and a Put back once its period has begun", async () => {
    // Period 1 begins at 8:00 and ends at 8:40 today.
    expect((await readRecheckCards(actor(DATA), TODAY, "08:00")).map((c) => c.id)).toEqual(["c1", "c3", "c5"]);
    expect((await readRecheckCards(actor(DATA), TODAY, "08:40")).map((c) => c.id)).toEqual(["c1", "c3"]);
  });
});

// The owner, 13 December 2026: the admin arranges every Section, so reads every card, but "Waiting for you"
// reminds her only of Sections nobody else arranges (sections_i_am_reminded_of()).
describe("readRecheckCards for Waiting for you, kept to the Sections it reminds the person of", () => {
  it("leaves out the cards of 4-A's lesson for Anita (admin), reminded of 4-B alone, where Mr Arun arranges 4-A", async () => {
    expect(await readRecheckCards(actor(DATA), TODAY, "07:30", async () => new Set(["4b"]))).toEqual([]);
  });

  it("keeps them for someone reminded of 4-A, the same cards as without the filter", async () => {
    const all = (await readRecheckCards(actor(DATA), TODAY, "07:30")).map((c) => c.id);
    expect((await readRecheckCards(actor(DATA), TODAY, "07:30", async () => new Set(["4a"]))).map((c) => c.id)).toEqual(all);
  });

  it("asks whom it reminds only once a card is open", async () => {
    let asked = 0;
    await readRecheckCards(actor({ "recheck_cards.select": { data: [] } }), TODAY, "09:00", async () => {
      asked += 1;
      return new Set();
    });
    expect(asked).toBe(0);
  });
});
