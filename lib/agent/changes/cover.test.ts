import { describe, expect, it, vi } from "vitest";
import type { ServerSupabase } from "../tools/context";
import { absenceSummary, absenceWhen, reportAbsenceChange, type ReportAbsence } from "./cover";
import { createMockSupabase } from "@/lib/test-utils/supabase-mock";
import { REAL_ABSENCE_ACTIONS, reportAbsenceRuntime, type AbsenceActions } from "./cover-run";
import { draftFrom, editedVersion } from "./spec";

// "I can't come" from the Rahat bar (docs/timetable.md, "From the Rahat bar"):
// the card, and its server half through the home page's own actions.

const P2 = "44444444-4444-4444-8444-444444444444";
const CARD = "cccccccc-0000-4000-8000-0000000000c1";
const ABSENCE = "aaaaaaaa-0000-4000-8000-0000000000a1";
const db = {} as ServerSupabase;

const WEDNESDAY: ReportAbsence = {
  startsOn: "2026-11-18",
  endsOn: "2026-11-18",
  periodIds: null,
  reason: "unwell",
  when: "Wednesday, 18 November 2026, the whole day",
  lessons: ["Period 1, Mathematics, 4-A", "Period 3, English, 3-B"],
  moreLessons: 0,
  coversOff: ["Your substitution for Period 4, Hindi, 5-A for Ms Rao on Wednesday 18 November is called off, and that class needs a substitute again."],
};

describe("the I can't come card", () => {
  it("reads the days, the reason, the lessons that will need cover, any cover it calls off, and who sees it", () => {
    expect(reportAbsenceChange.lines(WEDNESDAY)).toEqual([
      "Wednesday, 18 November 2026, the whole day",
      "Reason: Unwell or medical",
      "Your 2 lessons then, which will need a substitute:",
      "Period 1, Mathematics, 4-A",
      "Period 3, English, 3-B",
      "Your substitution for Period 4, Hindi, 5-A for Ms Rao on Wednesday 18 November is called off, and that class needs a substitute again.",
      "Whoever arranges substitutions for your classes sees it at once and chooses who takes each one.",
    ]);
    expect(reportAbsenceChange.lines({ ...WEDNESDAY, reason: null, lessons: [], coversOff: [] })).toEqual([
      "Wednesday, 18 November 2026, the whole day",
      "You teach no lesson then, so no class needs a substitute.",
      "Whoever arranges substitutions for your classes sees it at once and chooses who takes each one.",
    ]);
    expect(reportAbsenceChange.lines({ ...WEDNESDAY, lessons: ["Period 1, Mathematics, 4-A"], moreLessons: 4, coversOff: [] })).toContain("and 4 more");
    expect(reportAbsenceChange.lines({ ...WEDNESDAY, lessons: ["Period 1, Mathematics, 4-A"], coversOff: [] })).toContain("Your lesson then, which will need a substitute:");
  });

  it("says when in the card's words: one day, some periods, or several days", () => {
    expect(absenceWhen("2026-11-18", "2026-11-18", null)).toBe("Wednesday, 18 November 2026, the whole day");
    expect(absenceWhen("2026-11-18", "2026-11-18", ["Period 2"])).toBe("Wednesday, 18 November 2026, Period 2");
    expect(absenceWhen("2026-11-18", "2026-11-18", ["Period 2", "Period 3", "Period 5"])).toBe("Wednesday, 18 November 2026, Period 2, Period 3 and Period 5");
    expect(absenceWhen("2026-11-18", "2026-11-20", null)).toBe("Wednesday, 18 November 2026 to Friday, 20 November 2026");
    expect(absenceSummary(WEDNESDAY)).toBe("Told the school you can't come: Wednesday, 18 November 2026, the whole day");
  });

  it("reads an emergency's reason, her words and who decides whether it is paid, and lets Edit change only those", () => {
    const today = { ...WEDNESDAY, reason: "other" as const, emergency: true, note: "The school bus broke down on the way." };
    expect(reportAbsenceChange.lines(today)).toEqual([
      "Wednesday, 18 November 2026, the whole day",
      "Reason: Other emergency",
      'What happened: "The school bus broke down on the way."',
      "Your 2 lessons then, which will need a substitute:",
      "Period 1, Mathematics, 4-A",
      "Period 3, English, 3-B",
      "Your substitution for Period 4, Hindi, 5-A for Ms Rao on Wednesday 18 November is called off, and that class needs a substitute again.",
      "Whoever arranges substitutions for your classes sees it at once and chooses who takes each one.",
      "It comes off the kinds of leave your school takes sick days from, while one of them has a day left, and is leave without pay after that; whoever approves your leave, if anyone does, reads your reason and decides once whether the paid days stay paid.",
    ]);
    expect(draftFrom(reportAbsenceChange, today)).toEqual({ reason: "other", note: "The school bus broke down on the way." });
    expect(editedVersion(reportAbsenceChange, today, { reason: "family_emergency", note: "My mother fell ill." })).toMatchObject({ reason: "family_emergency", note: "My mother fell ill.", emergency: true });
    // An emergency keeps one of its three reasons and some words of hers.
    expect(editedVersion(reportAbsenceChange, today, { reason: "training", note: "x" })).toBeNull();
    expect(editedVersion(reportAbsenceChange, today, { reason: "unwell", note: "" })).toBeNull();
    expect(reportAbsenceChange.schema.safeParse({ ...WEDNESDAY, emergency: true, note: null }).success).toBe(false);
  });

  it("lets Edit change only the reason, and keeps some periods to one day", () => {
    const draft = draftFrom(reportAbsenceChange, WEDNESDAY);
    expect(draft).toEqual({ reason: "unwell" });
    expect(editedVersion(reportAbsenceChange, WEDNESDAY, { reason: "" })).toMatchObject({ reason: null, startsOn: "2026-11-18" });
    expect(editedVersion(reportAbsenceChange, WEDNESDAY, { reason: "training" })).toMatchObject({ reason: "training" });
    expect(editedVersion(reportAbsenceChange, WEDNESDAY, { reason: "fever" })).toBeNull();
    expect(reportAbsenceChange.schema.safeParse({ ...WEDNESDAY, endsOn: "2026-11-19", periodIds: [P2] }).success).toBe(false);
    expect(reportAbsenceChange.schema.safeParse({ ...WEDNESDAY, endsOn: "2026-11-17" }).success).toBe(false);
  });
});

// Tuesday 17 November 2026, 9:30 am in India.
const NOW = new Date("2026-11-17T04:00:00Z");

function actions(over: Partial<AbsenceActions> = {}) {
  return {
    now: () => NOW,
    report: vi.fn(async () => ({ ok: true as const, absenceId: ABSENCE })),
    withdraw: vi.fn(async () => ({ ok: true as const })),
    read: vi.fn(async () => ({ withdrawn: false, covered: false })),
    ...over,
  } satisfies AbsenceActions;
}

describe("sending I can't come", () => {
  it("sends exactly the card's days, periods and reason as the person's own absence, keyed by the card", async () => {
    const a = actions();
    const done = await reportAbsenceRuntime(a).carryOut({ ...WEDNESDAY, periodIds: [P2] }, { slug: "dev-school", db, cardId: CARD });
    expect(a.report).toHaveBeenCalledWith("dev-school", { startsOn: "2026-11-18", endsOn: "2026-11-18", periodIds: [P2], reason: "unwell", note: null, key: CARD });
    expect(done).toEqual({
      ok: true,
      summary: "Told the school you can't come: Wednesday, 18 November 2026, the whole day",
      before: null,
      after: { absenceId: ABSENCE, startsOn: "2026-11-18", endsOn: "2026-11-18", periodIds: [P2], reason: "unwell" },
      undoWith: { withdraw: ABSENCE },
    });
  });

  it("says the database's refusal in the form's words, and sends nothing for a card that is not right", async () => {
    const refused = actions({ report: vi.fn(async () => ({ ok: false as const, error: "Already marked away for some of those days or periods." })) });
    expect(await reportAbsenceRuntime(refused).carryOut(WEDNESDAY, { slug: "dev-school", db, cardId: CARD })).toEqual({
      ok: false,
      reason: "refused",
      words: "Already marked away for some of those days or periods.",
    });
    const a = actions();
    expect(await reportAbsenceRuntime(a).carryOut({ ...WEDNESDAY, staffId: "someone-else", startsOn: "tomorrow" }, { slug: "dev-school", db, cardId: CARD })).toMatchObject({ ok: false, reason: "not_valid" });
    expect(a.report).not.toHaveBeenCalled();
  });

  it("sends nothing for some periods of a day once the first of them is over on that day", async () => {
    const today = { ...WEDNESDAY, startsOn: "2026-11-17", endsOn: "2026-11-17", periodIds: [P2], overAt: "09:20" };
    const late = actions({ now: () => new Date("2026-11-17T03:55:00Z") });
    expect(await reportAbsenceRuntime(late).carryOut(today, { slug: "dev-school", db, cardId: CARD })).toEqual({
      ok: false,
      reason: "over",
      words: "A period on this card is over now, so nothing was sent. Ask Rahat again for the periods still to come.",
    });
    expect(late.report).not.toHaveBeenCalled();
    const early = actions({ now: () => new Date("2026-11-17T03:45:00Z") });
    expect(await reportAbsenceRuntime(early).carryOut(today, { slug: "dev-school", db, cardId: CARD })).toMatchObject({ ok: true });
    // A card for tomorrow's periods is not out of date at that hour today.
    const tomorrow = { ...today, startsOn: "2026-11-18", endsOn: "2026-11-18" };
    const sameHour = actions({ now: () => new Date("2026-11-17T03:55:00Z") });
    expect(await reportAbsenceRuntime(sameHour).carryOut(tomorrow, { slug: "dev-school", db, cardId: CARD })).toMatchObject({ ok: true });
  });

  it("takes the absence back on Undo, and leaves one taken back or covered since, saying so", async () => {
    const a = actions();
    expect(await reportAbsenceRuntime(a).undo({ after: {}, undoWith: { withdraw: ABSENCE } }, { slug: "dev-school", db, cardId: CARD })).toEqual({ ok: true, outcome: "undone" });
    expect(a.withdraw).toHaveBeenCalledWith("dev-school", ABSENCE);

    for (const since of [{ withdrawn: true, covered: false }, { withdrawn: false, covered: true }]) {
      // A cover arranged since is never called off by an Undo, even for a teacher who arranges her own classes' cover.
      const changed = actions({ read: vi.fn(async () => since) });
      expect(await reportAbsenceRuntime(changed).undo({ after: {}, undoWith: { withdraw: ABSENCE } }, { slug: "dev-school", db, cardId: CARD })).toEqual({ ok: true, outcome: "changed_since" });
      expect(changed.withdraw).not.toHaveBeenCalled();
    }

    const refused = actions({ withdraw: vi.fn(async () => ({ ok: false as const, error: "That absence is already over." })) });
    expect(await reportAbsenceRuntime(refused).undo({ after: {}, undoWith: { withdraw: ABSENCE } }, { slug: "dev-school", db, cardId: CARD })).toEqual({ ok: false, words: "That absence is already over." });
    const unread = actions({ read: vi.fn(async () => null) });
    expect(await reportAbsenceRuntime(unread).undo({ after: {}, undoWith: { withdraw: ABSENCE } }, { slug: "dev-school", db, cardId: CARD })).toEqual({ ok: false, words: "Rahat can't find the absence it sent." });
    expect(unread.withdraw).not.toHaveBeenCalled();
    expect(await reportAbsenceRuntime(a).undo({ after: {}, undoWith: {} }, { slug: "dev-school", db, cardId: CARD })).toMatchObject({ ok: false });
  });
});

describe("Undo's read", () => {
  it("asks whether the absence was taken back and whether a cover of it still stands from today on", async () => {
    const mock = createMockSupabase({
      user: { id: "u" },
      responses: { "staff_absences.select": { data: { withdrawn_at: null } }, "substitutions.select": { data: [{ id: "s1" }] } },
    });
    expect(await REAL_ABSENCE_ACTIONS.read(mock as unknown as ServerSupabase, ABSENCE)).toEqual({ withdrawn: false, covered: true });
    expect(mock.callsFor("substitutions")).toEqual(
      expect.arrayContaining([
        { table: "substitutions", method: "eq", args: ["absence_id", ABSENCE] },
        { table: "substitutions", method: "is", args: ["cancelled_at", null] },
      ]),
    );
    const gone = createMockSupabase({ user: { id: "u" }, responses: { "staff_absences.select": { data: null }, "substitutions.select": { data: [] } } });
    expect(await REAL_ABSENCE_ACTIONS.read(gone as unknown as ServerSupabase, ABSENCE)).toBeNull();
  });
});
