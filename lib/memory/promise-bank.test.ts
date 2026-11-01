import { describe, expect, it } from "vitest";
import { BANK_TODAY, HELD_OUT_BANK, PROMISE_BANK, TODO_BANK } from "./promise-bank";
import { findDayPhrases, resolveDay, sentencesOf } from "./promise-reader";

describe("the promise banks", () => {
  it("has about forty notes, then twice twenty held out, with unique ids and both kinds of answer in each", () => {
    expect(PROMISE_BANK.length).toBeGreaterThanOrEqual(40);
    expect(HELD_OUT_BANK).toHaveLength(20);
    expect(TODO_BANK).toHaveLength(20);
    const all = [...PROMISE_BANK, ...HELD_OUT_BANK, ...TODO_BANK];
    expect(new Set(all.map((b) => b.id)).size).toBe(all.length);
    for (const bank of [PROMISE_BANK, HELD_OUT_BANK, TODO_BANK]) {
      expect(bank.filter((b) => b.expected).length).toBeGreaterThan(5);
      expect(bank.filter((b) => !b.expected).length).toBeGreaterThan(5);
    }
  });

  it.each([
    ["the first bank", PROMISE_BANK],
    ["the held-out bank", HELD_OUT_BANK],
    ["the to-do bank", TODO_BANK],
  ])("%s labels every promise with what the reader can give: whole sentences as written, and a day code reads in them", (_, bank) => {
    for (const b of bank.filter((x) => x.expected)) {
      const sentences = sentencesOf(b.note);
      const at = b.note.indexOf(b.expected!.body);
      expect(at, b.id).toBeGreaterThanOrEqual(0);
      expect(sentences.map((s) => s.start), b.id).toContain(at);
      expect(sentences.map((s) => s.end), b.id).toContain(at + b.expected!.body.length);
      const days = findDayPhrases(b.note)
        .filter((d) => d.start >= at && d.end <= at + b.expected!.body.length)
        .map((d) => resolveDay(d.spec, BANK_TODAY));
      expect(days, b.id).toContain(b.expected!.dueOn);
    }
  });
});
