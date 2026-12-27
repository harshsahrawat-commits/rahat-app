import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { BUS_TAP_WORDS as words, namesOf, REFUSED_HINTS, refusedWhy, stateInWords, tapInWords } from "./bus-tap-words";

// The words of the marshal's page (docs/transport.md, "The marshal's page").
// "Handed to Meena Verma" and "Back at school with Mrs Gupta" are checks 12
// and 13 of the plan.

const at = Date.parse("2027-01-04T14:34:00+05:30");

describe("where a child is, under the name", () => {
  it("Diya's grandmother took her: Handed to Meena Verma, 2:34 pm at Sector 21 market", () => {
    expect(stateInWords("handed", { to: "Meena Verma", at, atStop: "Sector 21 market" })).toBe("Handed to Meena Verma, 2:34 pm at Sector 21 market");
  });

  it("nobody came for Diya: she is still on board, and later back at school with Mrs Gupta", () => {
    expect(stateInWords("nobody_came", { to: null, at, atStop: "Sector 21 market" })).toBe("Nobody came, still on board, 2:34 pm at Sector 21 market");
    expect(stateInWords("back_at_school", { to: "Mrs Gupta", at, atStop: null })).toBe("Back at school with Mrs Gupta, 2:34 pm");
  });

  it("Ramesh (driver) reads that a child was handed over, never to whom, and a child who was not on the list is on board like any other", () => {
    expect(stateInWords("handed", { to: null, at: null, atStop: null })).toBe("Handed over");
    expect(stateInWords("not_listed", { to: null, at, atStop: null })).toBe("On board, 2:34 pm");
  });
});

describe("who may take a child, on the marshal's buttons", () => {
  it("Diya's mother and her grandmother, whom the family wrote down as Grandmother, read the same way: Meena Verma (grandmother)", () => {
    expect(words.person("Meena Verma", "Grandmother")).toBe("Meena Verma (grandmother)");
    expect(words.person("Seema Test", "mother")).toBe("Seema Test (mother)");
    expect(words.person("Mr Rao", null)).toBe("Mr Rao");
  });
});

describe("the line under Set off and Bus empty", () => {
  it("names up to five children the bus waits for, and says how many more there are", () => {
    expect(namesOf(["Aarav", "Diya"])).toBe("Aarav, Diya");
    expect(namesOf(["Aarav", "Bina", "Charu", "Diya", "Esha"])).toBe("Aarav, Bina, Charu, Diya, Esha");
    expect(namesOf(["Aarav", "Bina", "Charu", "Diya", "Esha", "Farhan", "Gita"])).toBe("Aarav, Bina, Charu, Diya, Esha and 2 more");
  });

  it("counts who is on board, who has no tap yet and who is not here, and leaves out what is none", () => {
    expect(words.counts(12, 3, 1)).toBe("12 on board, 3 with no tap yet, 1 not here");
    expect(words.counts(0, 0, 0)).toBe("0 on board");
  });
});

describe("a tap Rahat refused", () => {
  it("has a sentence of its own for every reason the record can refuse a tap", () => {
    const dir = path.join(process.cwd(), "supabase", "migrations");
    const sql = readdirSync(dir)
      .filter((file) => file >= "20261224030000")
      .map((file) => readFileSync(path.join(dir, file), "utf8"))
      .flatMap((file) => file.match(/create (?:or replace )?function public\.bus_tap\([\s\S]*?\n\$\$;/g) ?? [])
      .at(-1)!;
    const reasons = new Set([...sql.matchAll(/hint = '(\w+)'/g)].map((m) => m[1]!));
    // A tap that cannot be read is this page's own mistake, not something the marshal did: she is asked to tap again.
    reasons.delete("bus_tap_unreadable");
    expect(reasons.size).toBeGreaterThan(15);
    expect([...REFUSED_HINTS].sort()).toEqual([...reasons].sort());
    expect(refusedWhy("bus_tap_unreadable")).toBe("Rahat could not read it. Tap again.");
  });

  it("is said with the child, the tap and why", () => {
    expect(words.refused("Diya Test", tapInWords("handed"), refusedWhy("bus_tap_person"))).toBe("Diya Test, Hand over: This person may not collect the child any more.");
    expect(words.refused(null, tapInWords("empty"), refusedWhy("bus_tap_on_board"))).toBe("Bus empty: A child is still on board.");
  });
});

describe("taps that have not reached Rahat", () => {
  it("one and several are said rightly, with what happens to them", () => {
    expect(words.waiting(1)).toBe("1 tap is not sent. It goes by itself when the signal is back.");
    expect(words.waiting(3)).toBe("3 taps are not sent. They go by themselves when the signal is back.");
    expect(words.kept(2)).toBe("2 taps are safe on this phone and will be sent after you sign in.");
  });
});
