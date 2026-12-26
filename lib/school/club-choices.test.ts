import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { checkClubDetails, CLUB_LINE_MAX, CLUB_PLACES_BY, CLUB_PLACES_MAX, classesInShort, isReadyForFamilies } from "./club-choices";

/** What a club is, held to the migration that decides it (20261223230000). */

const sql = readFileSync(join(process.cwd(), "supabase/migrations/20261223230000_club_choices.sql"), "utf8");
const typed = (more: object = {}) => ({ about: "Build and drive small robots", learns: "Motors, sensors and simple code", places: "30", everyClass: false, classes: ["c6", "c7"], ...more });

describe("what a club is, as families read it before they choose", () => {
  it("stops the two lines and the places where the database does", () => {
    for (const line of ["about", "learns"]) expect(sql).toContain(`char_length(${line}) between 1 and ${CLUB_LINE_MAX}`);
    expect(sql).toContain(`places between 1 and ${CLUB_PLACES_MAX}`);
    expect(checkClubDetails(typed({ about: "x".repeat(CLUB_LINE_MAX + 1) }))).toEqual({ ok: false, wrong: "about" });
    expect(checkClubDetails(typed({ learns: "x".repeat(CLUB_LINE_MAX + 1) }))).toEqual({ ok: false, wrong: "learns" });
  });

  it("knows the ways the database gives a full club's places, a fair draw being what a school gets without choosing", () => {
    expect(sql).toContain(`places_by text not null default '${CLUB_PLACES_BY[0]}' check (places_by in (${CLUB_PLACES_BY.map((w) => `'${w}'`).join(", ")}))`);
  });

  it("Robotics keeps its two lines tidied, 30 places and its Classes, each once", () => {
    expect(checkClubDetails(typed({ about: "  Build and drive\nsmall robots ", classes: ["c6", "c7", "c6"] }))).toEqual({
      ok: true,
      details: { about: "Build and drive small robots", learns: "Motors, sensors and simple code", places: 30, classes: ["c6", "c7"] },
    });
  });

  it("no number means no limit, every Class is said aloud, and a line may wait", () => {
    expect(checkClubDetails(typed({ classes: [] }))).toEqual({ ok: false, wrong: "classes" });
    expect(checkClubDetails(typed({ learns: " ", places: " ", everyClass: true }))).toEqual({
      ok: true,
      details: { about: "Build and drive small robots", learns: null, places: null, classes: [] },
    });
  });

  it("refuses places that are no whole number from 1 to 1000", () => {
    for (const places of ["0", "-3", "12.5", "1001", "thirty", "3e2"]) expect(checkClubDetails(typed({ places })), places).toEqual({ ok: false, wrong: "places" });
    for (const places of ["1", "1000", " 040 "]) expect(checkClubDetails(typed({ places })), places).toMatchObject({ ok: true });
  });

  it("is ready for families once it says both what it is and what children learn", () => {
    expect(isReadyForFamilies({ about: "Build robots", learns: "Motors" })).toBe(true);
    expect(isReadyForFamilies({ about: "Build robots", learns: null })).toBe(false);
    expect(isReadyForFamilies({ about: null, learns: "Motors" })).toBe(false);
  });
});

describe("a club's Classes in a few words", () => {
  const school = ["I", "II", "III", "IV", "V"].map((name) => ({ id: name, name: `Class ${name}` }));
  const of = (...ids: string[]) => classesInShort(school, new Set(ids));

  it("three or more in a row are said as the first to the last", () => {
    expect(of("II", "III", "IV")).toBe("Class II to Class IV");
    expect(of("I", "III", "IV", "V")).toBe("Class I, Class III to Class V");
  });

  it("two are named, and the order is the school's", () => {
    expect(of("IV", "III")).toBe("Class III, Class IV");
    expect(of("V")).toBe("Class V");
  });
});
