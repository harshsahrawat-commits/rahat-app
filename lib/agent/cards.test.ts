import { describe, expect, it } from "vitest";
import { cardState, changeUndoOpen, dayInWords, DONE_WORDS, doneWhen, furtherAlong, preparedAway, shownCard, thingsSinceYesterday, timeInIndia, undoOpen, undoUntil, type CardRow } from "./cards";

const NOW = new Date("2026-11-04T10:00:00Z");

const row = (over: Partial<CardRow> = {}): CardRow => ({
  id: "card-1",
  run_id: "run-1",
  tool: "add_to_diary",
  title: "Add to your diary",
  proposal: { words: "Call Aarav's mother", dueOn: "2026-11-06" },
  final: null,
  edited: false,
  cannot_undo: false,
  status: "waiting",
  outcome: null,
  outcome_reason: null,
  expires_at: "2026-11-11T09:00:00Z",
  ...over,
});

describe("a card's state", () => {
  it("is waiting until its 7 days pass, then expired even before the clock marks it", () => {
    expect(cardState(row(), NOW)).toBe("waiting");
    expect(cardState(row({ expires_at: "2026-11-04T09:59:59Z" }), NOW)).toBe("expired");
  });

  it("reads an approved card by what came of it", () => {
    expect(cardState(row({ status: "approved" }), NOW)).toBe("approved");
    expect(cardState(row({ status: "approved", outcome: "done" }), NOW)).toBe("done");
    expect(cardState(row({ status: "approved", outcome: "failed" }), NOW)).toBe("failed");
    for (const status of ["declined", "expired", "cancelled"] as const) expect(cardState(row({ status }), NOW)).toBe(status);
  });

  it("is shown with its change, and the reason a failed one gives", () => {
    const done = shownCard(row({ status: "approved", outcome: "done", final: { words: "Call", dueOn: null }, edited: true }), {
      id: "step-1",
      card_id: "card-1",
      summary: "Added to your diary: Call",
      done_at: "2026-11-04T09:50:00Z",
      undo_outcome: null,
    }, NOW);
    expect(done).toMatchObject({ state: "done", final: { words: "Call", dueOn: null }, edited: true, change: { stepId: "step-1", undo: null }, failed: null });
    expect(shownCard(row({ status: "approved", outcome: "failed", outcome_reason: "refused" }), null, NOW)).toMatchObject({ state: "failed", failed: "refused", change: null });
    expect(shownCard(row({ proposal: [] as unknown }), null, NOW).proposal).toEqual({});
  });
});

describe("Undo", () => {
  const card = (doneAt: string, over: { undo?: "undone" | "changed_since" | null; cannotUndo?: boolean } = {}) => ({
    state: "done" as const,
    cannotUndo: over.cannotUndo ?? false,
    change: { stepId: "s", summary: "x", doneAt, undo: over.undo ?? null },
  });

  it("is open for 30 minutes after the change, once, and never for one that cannot be undone", () => {
    expect(undoUntil("2026-11-04T09:45:00Z").toISOString()).toBe("2026-11-04T10:15:00.000Z");
    expect(undoOpen(card("2026-11-04T09:31:00Z"), NOW)).toBe(true);
    expect(undoOpen(card("2026-11-04T09:30:00Z"), NOW)).toBe(false);
    expect(undoOpen(card("2026-11-04T09:50:00Z", { undo: "undone" }), NOW)).toBe(false);
    expect(undoOpen(card("2026-11-04T09:50:00Z", { cannotUndo: true }), NOW)).toBe(false);
    expect(undoOpen({ state: "approved", cannotUndo: false, change: null }, NOW)).toBe(false);
  });
});

describe("a card drawn again", () => {
  const at = (state: "waiting" | "done" | "declined", undo: "undone" | "changed_since" | null = null, id = "card-1") => ({
    id,
    state,
    change: state === "done" ? { stepId: "s", summary: "x", doneAt: "2026-11-04T09:50:00Z", undo } : null,
  });

  it("starts from what this tab last saw it become, when that is further along", () => {
    expect(furtherAlong(at("done"), at("waiting"))).toEqual(at("done"));
    expect(furtherAlong(at("declined"), at("waiting"))).toEqual(at("declined"));
    expect(furtherAlong(at("done", "undone"), at("waiting"))).toEqual(at("done", "undone"));
    expect(furtherAlong(at("done", "undone"), at("done"))).toEqual(at("done", "undone"));
  });

  it("keeps the card it was handed when nothing newer was seen, or the handed one is as far or further", () => {
    expect(furtherAlong(undefined, at("waiting"))).toEqual(at("waiting"));
    expect(furtherAlong(at("done"), at("done", "changed_since"))).toEqual(at("done", "changed_since"));
    expect(furtherAlong(at("done"), at("declined"))).toEqual(at("declined"));
    expect(furtherAlong(at("done", null, "card-2"), at("waiting"))).toEqual(at("waiting"));
  });
});

describe("the words", () => {
  it("writes a day in words, day first, and a time as India's", () => {
    expect(dayInWords("2026-11-06")).toBe("Friday, 6 November 2026");
    expect(timeInIndia(new Date("2026-11-04T11:05:00Z"))).toBe("4:35 pm");
    expect(timeInIndia(new Date("2026-11-04T03:30:00Z"))).toBe("9:00 am");
  });
});

describe("What Rahat did for you", () => {
  // 4:30 pm in India on Wednesday, 4 November 2026.
  const now = new Date("2026-11-04T11:00:00Z");

  it("says when a change was made, in India", () => {
    expect(doneWhen("2026-11-04T11:00:00Z", now)).toBe("Today at 4:30 pm");
    expect(doneWhen("2026-11-03T03:40:00Z", now)).toBe("Yesterday at 9:10 am");
    expect(doneWhen("2026-11-02T11:05:00Z", now)).toBe("2 November at 4:35 pm");
    // 11:30 pm UTC on 3 November is already 4 November in India.
    expect(doneWhen("2026-11-03T23:30:00Z", now)).toBe("Today at 5:00 am");
  });

  it("says inside a sentence when Rahat prepared something while the person was away", () => {
    expect(preparedAway("2026-11-04T09:30:00Z", now)).toBe("Prepared while you were away, today at 3:00 pm");
    expect(preparedAway("2026-11-03T03:40:00Z", now)).toBe("Prepared while you were away, yesterday at 9:10 am");
    expect(preparedAway("2026-11-02T11:05:00Z", now)).toBe("Prepared while you were away, 2 November at 4:35 pm");
  });

  it("offers Undo for 30 minutes, once, and never on a change that cannot be undone", () => {
    const change = { cannotUndo: false, undo: null, doneAt: "2026-11-04T10:45:00Z" } as const;
    expect(changeUndoOpen(change, now)).toBe(true);
    expect(changeUndoOpen(change, new Date("2026-11-04T11:15:00Z"))).toBe(false);
    expect(changeUndoOpen({ ...change, undo: "undone" }, now)).toBe(false);
    expect(changeUndoOpen({ ...change, cannotUndo: true }, now)).toBe(false);
  });

  it("counts the changes of today and yesterday in India that still stand, for the home page's line", () => {
    const changes = [
      { doneAt: "2026-11-04T10:00:00Z", undo: null },
      { doneAt: "2026-11-04T09:00:00Z", undo: "undone" },
      { doneAt: "2026-11-03T05:00:00Z", undo: "changed_since" },
      // 6:00 pm UTC on 2 November is 11:30 pm in India, the day before yesterday.
      { doneAt: "2026-11-02T18:00:00Z", undo: null },
    ] as const;
    expect(thingsSinceYesterday(changes, now)).toBe(2);
    expect(thingsSinceYesterday([], now)).toBe(0);
    expect(DONE_WORDS.opener(1)).toBe("Rahat did 1 thing for you");
    expect(DONE_WORDS.opener(2)).toBe("Rahat did 2 things for you");
  });
});
