import { describe, expect, it } from "vitest";
import { isTicked, unsavedChildren } from "./group-children";

/** 8-A on the Chess Club's page: Meera and Rohan are in it, Aarav is not. */
const EIGHT_A = [
  { id: "meera", inIt: true },
  { id: "rohan", inIt: true },
  { id: "aarav", inIt: false },
];

describe("choosing who is in the Chess Club", () => {
  it("saves only what changed: Aarav joins, Rohan is taken out, Meera stays as she is", () => {
    expect(unsavedChildren(EIGHT_A, { aarav: true, rohan: false })).toEqual([
      { student: "rohan", joins: false },
      { student: "aarav", joins: true },
    ]);
  });

  it("has nothing to save once a tick is put back", () => {
    expect(unsavedChildren(EIGHT_A, {})).toEqual([]);
    expect(unsavedChildren(EIGHT_A, { aarav: false, rohan: true })).toEqual([]);
  });

  it("shows the tick chosen on the page, or else what is saved", () => {
    expect(EIGHT_A.map((c) => isTicked(c, { rohan: false }))).toEqual([true, false, false]);
  });

  it("leaves out a tick for a child who is no longer in the Section", () => {
    expect(unsavedChildren(EIGHT_A, { zoya: true })).toEqual([]);
  });
});
