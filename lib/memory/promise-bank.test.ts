import { describe, expect, it } from "vitest";
import { PROMISE_BANK } from "./promise-bank";
import { mayHoldPromise, sentencesOf } from "./promise-reader";

describe("the promise bank", () => {
  it("has about forty notes with unique ids, both kinds of answer among them", () => {
    expect(PROMISE_BANK.length).toBeGreaterThanOrEqual(40);
    expect(new Set(PROMISE_BANK.map((b) => b.id)).size).toBe(PROMISE_BANK.length);
    expect(PROMISE_BANK.filter((b) => b.expected).length).toBeGreaterThan(15);
    expect(PROMISE_BANK.filter((b) => !b.expected).length).toBeGreaterThan(15);
  });

  it("labels every promise with words the reader can give: whole sentences of the note, as written", () => {
    for (const b of PROMISE_BANK.filter((x) => x.expected)) {
      const sentences = sentencesOf(b.note);
      const starts = sentences.map((s) => s.start);
      const ends = sentences.map((s) => s.end);
      const at = b.note.indexOf(b.expected!.body);
      expect(at, b.id).toBeGreaterThanOrEqual(0);
      expect(starts, b.id).toContain(at);
      expect(ends, b.id).toContain(at + b.expected!.body.length);
      expect(mayHoldPromise(b.note), b.id).toBe(true);
    }
  });
});
