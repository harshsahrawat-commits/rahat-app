import { describe, expect, it } from "vitest";
import { DEFAULT_TERMS } from "@/lib/terms";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { askedAboutCover, coverWaitingItems, leftWaitingItems } from "./waiting-item";

describe("coverWaitingItems", () => {
  it("makes one item a day with periods still needing cover, due that day, opening the Cover page on it", () => {
    const got = coverWaitingItems(
      "dev-school",
      [
        { day: "2026-11-17", periods: 1, names: ["Mrs Sharma"] },
        { day: "2026-11-18", periods: 3, names: ["Mrs Sharma", "Mr Mehta"] },
      ],
      "2026-11-17",
      DEFAULT_TERMS,
    );
    expect(got.map((i) => [i.key, i.what, i.detail, i.dueOn, i.href, i.action])).toEqual([
      ["cover:2026-11-17", "1 period needs a substitute today", "Mrs Sharma is away.", "2026-11-17", "/dev-school/cover", "Arrange substitutions"],
      ["cover:2026-11-18", "3 periods need a substitute tomorrow", "Mrs Sharma and Mr Mehta are away.", "2026-11-18", "/dev-school/cover?on=2026-11-18", "Arrange substitutions"],
    ]);
    expect(got.every((i) => !i.urgent && i.arrived === null)).toBe(true);
  });
});

// Mrs Gupta's last day is Thursday 31 December 2026 (#1106).
describe("leftWaitingItems", () => {
  it("tells whoever arranges substitutions a week ahead that her lessons will have no teacher, and that the admin gives them away the day after her last day, opening the Substitution page on the first such day", () => {
    const [item, ...rest] = leftWaitingItems("dev-school", [{ staffId: "gupta", name: "Mrs Gupta", leftOn: "2026-12-31", from: "2027-01-01" }], "2026-12-24", DEFAULT_TERMS);
    expect(rest).toEqual([]);
    expect([item!.key, item!.what, item!.detail, item!.dueOn, item!.href, item!.action]).toEqual([
      "cover-left:gupta",
      "Mrs Gupta's lessons have no teacher from Friday 1 January",
      "Their last day is Thursday 31 December. A change in School set-up › Timetable starts the day it is made, so the admin gives each lesson to another teacher there on Friday 1 January.",
      "2027-01-01",
      "/dev-school/cover?on=2027-01-01",
      "See the lessons",
    ]);
    expect(!item!.urgent && item!.arrived === null).toBe(true);
  });

  it("says today once her last day has passed, until the admin gives the lessons away", () => {
    const [item] = leftWaitingItems("dev-school", [{ staffId: "gupta", name: "Mrs Gupta", leftOn: "2026-12-31", from: "2027-01-04" }], "2027-01-04", DEFAULT_TERMS);
    expect([item!.what, item!.detail, item!.href]).toEqual([
      "Mrs Gupta's lessons have no teacher today",
      "Their last day was Thursday 31 December. Until the admin gives each lesson to another teacher in School set-up › Timetable, each class needs someone.",
      "/dev-school/cover",
    ]);
    expect(leftWaitingItems("dev-school", [{ staffId: "gupta", name: "Mrs Gupta", leftOn: "2026-12-31", from: "2027-01-05" }], "2027-01-04", DEFAULT_TERMS)[0]!.what).toBe(
      "Mrs Gupta's lessons have no teacher from tomorrow",
    );
  });
});

// The owner, 13 December 2026: "Let the admin also arrange substitutions".
describe("who Waiting for you asks about substitutions", () => {
  it("asks Mr Arun (teacher; Substitution in Charge of Class III) and Mrs Rao (principal)", () => {
    expect(askedAboutCover(false, true)).toBe(true);
    expect(askedAboutCover(false, false)).toBe(true);
  });

  it("does not ask Anita (school admin), who may arrange substitutions for every Section, so nobody is reminded twice", () => {
    expect(askedAboutCover(true, false)).toBe(false);
  });

  it("asks Anita when she holds the Substitution in Charge herself", () => {
    expect(askedAboutCover(true, true)).toBe(true);
  });

  it("is asked both for the days needing a substitute and for the substitutions a closed day re-checks", () => {
    const waiting = readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../waiting.ts"), "utf8");
    for (const fn of ["coverItems", "recheckItems"]) {
      const body = waiting.slice(waiting.indexOf(`async function ${fn}(`));
      expect(body.slice(0, body.indexOf("\n}\n")), fn).toMatch(/askedAboutCoverHere\(actor, today\)/);
    }
  });
});
