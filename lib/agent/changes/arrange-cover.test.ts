import { describe, expect, it, vi } from "vitest";
import { createMockSupabase } from "@/lib/test-utils/supabase-mock";
import type { ServerSupabase } from "../tools/context";
import { arrangeCoverChange, arrangeSummary, type ArrangeCover } from "./arrange-cover";
import { arrangeCoverRuntime, REAL_ARRANGE_ACTIONS, type ArrangeActions, type StandingCover } from "./arrange-cover-run";
import { draftFrom } from "./spec";

// "Arrange cover" from the Rahat bar (docs/timetable.md, "From the Rahat
// bar"): the card, and its server half through the Cover page's own action.

const L1 = "00000000-0000-4000-8000-000000000201";
const L4 = "00000000-0000-4000-8000-000000000204";
const TARUN = "00000000-0000-4000-8000-000000000103";
const KHAN = "00000000-0000-4000-8000-000000000104";
const CARD = "cccccccc-0000-4000-8000-0000000000c2";
const db = {} as ServerSupabase;

const TUESDAY: ArrangeCover = {
  day: "2026-11-17",
  when: "Tuesday, 17 November 2026",
  covers: [
    { lessonId: L1, kind: "substitute", staffId: TARUN, line: "Period 1, English, 3-A, Mrs Sharma's: Tarun Mehta teaches it (substitute). Free in Period 1, and teaches 3-A." },
    { lessonId: L4, kind: "supervision", staffId: KHAN, line: "Period 3, English, 5-A, Ms Rao's: Imran Khan sits with the class (supervision)." },
  ],
  left: ["Period 3, Hindi, 3-A, 3-B, Mrs Sharma's: nobody is free within the school's substitution rules. Choose someone on the Substitution page, or name them to Rahat."],
};

describe("the Arrange cover card", () => {
  it("reads the day, each cover, the periods left for the Cover page and that each teacher sees theirs at once, with the page's own Confirm", () => {
    expect(arrangeCoverChange.lines(TUESDAY)).toEqual(["Tuesday, 17 November 2026", TUESDAY.covers[0]!.line, TUESDAY.covers[1]!.line, TUESDAY.left[0], "Each teacher sees their substitution on their calendar at once."]);
    expect(arrangeCoverChange.approve?.label(TUESDAY)).toBe("Confirm 2 substitutions");
    expect(arrangeCoverChange.approve?.label({ ...TUESDAY, covers: [TUESDAY.covers[0]!] })).toBe("Confirm 1 substitution");
    expect(arrangeCoverChange.approve?.cannotUndo).toContain("call a substitution off on the Substitution page");
    expect(arrangeSummary(TUESDAY)).toBe("Confirmed 2 substitutions for Tuesday, 17 November 2026");
  });

  it("opens nothing to edit, and holds each lesson once", () => {
    expect(draftFrom(arrangeCoverChange, TUESDAY)).toEqual({});
    expect(arrangeCoverChange.schema.safeParse({ ...TUESDAY, covers: [TUESDAY.covers[0], TUESDAY.covers[0]] }).success).toBe(false);
    expect(arrangeCoverChange.schema.safeParse({ ...TUESDAY, covers: [] }).success).toBe(false);
  });
});

// Tuesday 17 November 2026, 9:30 am in India.
const NOW = new Date("2026-11-17T04:00:00Z");

function actions(standing: Map<string, StandingCover> = new Map(), over: Partial<ArrangeActions> = {}) {
  return {
    now: () => NOW,
    confirm: vi.fn(async () => ({ ok: true as const })),
    standing: vi.fn(async () => standing),
    ...over,
  } satisfies ArrangeActions;
}

describe("confirming Arrange cover", () => {
  it("confirms exactly the card's covers through the Cover page's action, all at once", async () => {
    const a = actions();
    const done = await arrangeCoverRuntime(a).carryOut(TUESDAY, { slug: "dev-school", db, cardId: CARD });
    expect(a.standing).toHaveBeenCalledWith(db, "2026-11-17", [L1, L4]);
    expect(a.confirm).toHaveBeenCalledWith("dev-school", [
      { lessonId: L1, onDate: "2026-11-17", kind: "substitute", staffId: TARUN },
      { lessonId: L4, onDate: "2026-11-17", kind: "supervision", staffId: KHAN },
    ]);
    expect(done).toEqual({
      ok: true,
      summary: "Confirmed 2 substitutions for Tuesday, 17 November 2026",
      before: null,
      after: { day: "2026-11-17", covers: [{ lessonId: L1, staffId: TARUN, kind: "substitute" }, { lessonId: L4, staffId: KHAN, kind: "supervision" }] },
      undoWith: {},
    });
  });

  it("confirms nothing when a colleague has arranged one of its periods since, and again when a cover stands as the card has it", async () => {
    const since = actions(new Map([[L4, { staffId: TARUN, kind: "supervision" }]]));
    expect(await arrangeCoverRuntime(since).carryOut(TUESDAY, { slug: "dev-school", db, cardId: CARD })).toEqual({
      ok: false,
      reason: "changed_since",
      words: "Someone arranged a substitute for one of these periods since Rahat proposed this, so nothing was confirmed. Ask Rahat again for the periods still needing a substitute.",
    });
    expect(since.confirm).not.toHaveBeenCalled();
    // A second Approve finds its own covers standing, and confirm_cover() keeps them.
    const again = actions(new Map([[L1, { staffId: TARUN, kind: "substitute" }]]));
    expect(await arrangeCoverRuntime(again).carryOut(TUESDAY, { slug: "dev-school", db, cardId: CARD })).toMatchObject({ ok: true });
    // When every cover on the card already stands, nothing is confirmed or recorded (#884).
    const all = actions(new Map([[L1, { staffId: TARUN, kind: "substitute" }], [L4, { staffId: KHAN, kind: "supervision" }]]));
    expect(await arrangeCoverRuntime(all).carryOut(TUESDAY, { slug: "dev-school", db, cardId: CARD })).toEqual({
      ok: false,
      reason: "already_confirmed",
      words: "These substitutions were already confirmed, so nothing more was done.",
    });
    expect(all.confirm).not.toHaveBeenCalled();
  });

  it("replaces the cover of a colleague who has left the school, as the card says", async () => {
    const GONE = "00000000-0000-4000-8000-000000000109";
    const replacing = { ...TUESDAY, covers: [{ ...TUESDAY.covers[0]!, was: GONE }] };
    const a = actions(new Map([[L1, { staffId: GONE, kind: "supervision" }]]));
    expect(await arrangeCoverRuntime(a).carryOut(replacing, { slug: "dev-school", db, cardId: CARD })).toMatchObject({ ok: true });
    expect(a.confirm).toHaveBeenCalledWith("dev-school", [{ lessonId: L1, onDate: "2026-11-17", kind: "substitute", staffId: TARUN }]);
  });

  it("confirms nothing once the first of its periods is over on its day, in the bar's words", async () => {
    const today = { ...TUESDAY, overAt: "09:20" };
    const late = actions(new Map(), { now: () => new Date("2026-11-17T03:55:00Z") });
    expect(await arrangeCoverRuntime(late).carryOut(today, { slug: "dev-school", db, cardId: CARD })).toEqual({
      ok: false,
      reason: "over",
      words: "A period on this card is over now, so nothing was confirmed. Ask Rahat again for the periods that still need a substitute.",
    });
    expect(late.confirm).not.toHaveBeenCalled();
    const early = actions(new Map(), { now: () => new Date("2026-11-17T03:45:00Z") });
    expect(await arrangeCoverRuntime(early).carryOut(today, { slug: "dev-school", db, cardId: CARD })).toMatchObject({ ok: true });
    // A card for tomorrow is not out of date at that hour today.
    const sameHour = actions(new Map(), { now: () => new Date("2026-11-17T03:55:00Z") });
    expect(await arrangeCoverRuntime(sameHour).carryOut({ ...today, day: "2026-11-18" }, { slug: "dev-school", db, cardId: CARD })).toMatchObject({ ok: true });
  });

  it("says the database's refusal in the page's words, and sends nothing for a card that is not right", async () => {
    const refused = actions(new Map(), { confirm: vi.fn(async () => ({ ok: false as const, error: "Someone you chose teaches or substitutes in another class then." })) });
    expect(await arrangeCoverRuntime(refused).carryOut(TUESDAY, { slug: "dev-school", db, cardId: CARD })).toEqual({ ok: false, reason: "refused", words: "Someone you chose teaches or substitutes in another class then." });
    const a = actions();
    expect(await arrangeCoverRuntime(a).carryOut({ ...TUESDAY, covers: [{ ...TUESDAY.covers[0], staffId: "someone" }] }, { slug: "dev-school", db, cardId: CARD })).toMatchObject({ ok: false, reason: "not_valid" });
    expect(a.confirm).not.toHaveBeenCalled();
  });

  it("has no Undo: a cover is called off on the Cover page", async () => {
    expect(await arrangeCoverRuntime(actions()).undo({ after: {}, undoWith: {} }, { slug: "dev-school", db, cardId: CARD })).toEqual({
      ok: false,
      words: "Each teacher already sees their substitution, so it can't be taken back here. You can call a substitution off on the Substitution page.",
    });
  });
});

describe("Arrange cover's read", () => {
  it("asks for the covers that stand that day for the card's lessons", async () => {
    const mock = createMockSupabase({ user: { id: "u" }, responses: { "substitutions.select": { data: [{ lesson_id: L1, staff_id: TARUN, kind: "substitute" }] } } });
    expect(await REAL_ARRANGE_ACTIONS.standing(mock as unknown as ServerSupabase, "2026-11-17", [L1, L4])).toEqual(new Map([[L1, { staffId: TARUN, kind: "substitute" }]]));
    expect(mock.callsFor("substitutions")).toEqual(
      expect.arrayContaining([
        { table: "substitutions", method: "eq", args: ["on_date", "2026-11-17"] },
        { table: "substitutions", method: "is", args: ["cancelled_at", null] },
        { table: "substitutions", method: "in", args: ["lesson_id", [L1, L4]] },
      ]),
    );
  });
});
