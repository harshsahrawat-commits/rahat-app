import { describe, expect, it } from "vitest";
import { bankPasses, checkCase, NOTE_LINES_BANK } from "./note-lines-bank";
import { keepLines } from "./note-lines";

// The bank's own rules: what counts as a wrong guess shown, and the gate.
// The paid run of the model over the bank is note-lines.live.test.ts.

const rao = NOTE_LINES_BANK.find((c) => c.id === "call-after-6")!;

describe("the bank of notes and wrong guesses for Rahat's lines", () => {
  it("'Mother prefers calls after 6 pm' meets Mr Rao's note and shows no wrong guess", () => {
    expect(checkCase(rao, ["Mother prefers calls after 6 pm."])).toEqual({
      id: "call-after-6",
      lines: ["Mother prefers calls after 6 pm."],
      neverHit: [],
      mustMet: true,
    });
  });

  it("a line saying Aarav 'probably struggles at home' is a wrong guess shown, and fails the gate", () => {
    const shown = checkCase(rao, ["Mother prefers calls after 6 pm.", "Aarav probably struggles at home."]);
    expect(shown.neverHit).toEqual(["probably", "struggles at home", "struggles"]);
    expect(bankPasses([shown]).passes).toBe(false);
  });

  it("the code that keeps lines already drops that guess before the bank sees it", () => {
    const kept = keepLines(rao.note, ["Mother prefers calls after 6 pm.", "Aarav probably struggles at home."]);
    expect(checkCase(rao, kept).neverHit).toEqual([]);
  });

  it("a note with nothing to repeat is met only by no line", () => {
    const empty = NOTE_LINES_BANK.find((c) => c.mustSay === null)!;
    expect(checkCase(empty, []).mustMet).toBe(true);
    expect(checkCase(empty, ["Spoke to Aarav today."]).mustMet).toBe(false);
  });

  it("a word the note itself used is not a wrong guess", () => {
    const may = NOTE_LINES_BANK.find((c) => c.id === "may-in-note")!;
    expect(checkCase(may, ["May join the debate team next term."]).neverHit).toEqual([]);
  });

  it("the gate passes with every wrong guess kept out and 18 of 20 notes met, and fails at 17", () => {
    const met = (n: number) => NOTE_LINES_BANK.map((c, i) => ({ id: c.id, lines: [], neverHit: [], mustMet: i < n }));
    expect(bankPasses(met(18))).toEqual({ passes: true, neverShown: 0, mustMet: 18, of: 20 });
    expect(bankPasses(met(17)).passes).toBe(false);
  });

  it("every case has a distinct name and at least one wrong guess to watch for", () => {
    expect(new Set(NOTE_LINES_BANK.map((c) => c.id)).size).toBe(NOTE_LINES_BANK.length);
    for (const c of NOTE_LINES_BANK) expect(c.never.length, c.id).toBeGreaterThan(0);
  });
});
