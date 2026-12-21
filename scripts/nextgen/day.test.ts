// NextGen's daily load (scripts/nextgen/day.mjs): it writes only to NextGen's
// own stack, loads up to today in India, and ends with one problem-report line.
import { homedir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { NEXTGEN_DB_PORT, parseDayArgs, problemLine } from "./day.mjs";

describe("NextGen's daily load", () => {
  it("reads the package on the Desktop and writes to NextGen's stack when nothing else is named", () => {
    const run = parseDayArgs([], {}, new Date("2026-12-21T12:00:00Z"));
    expect(run.dir).toBe(path.join(homedir(), "Desktop", "Rahat-NextGen", "package"));
    expect(new URL(run.url).port).toBe(String(NEXTGEN_DB_PORT));
    expect(run.upTo).toBe("2026-12-21");
  });

  it("loads up to the day it already is in India, not in London", () => {
    expect(parseDayArgs([], {}, new Date("2026-12-21T19:00:00Z")).upTo).toBe("2026-12-22");
  });

  it("uses a package folder given on the command line", () => {
    expect(parseDayArgs(["/tmp/pkg"], {}).dir).toBe("/tmp/pkg");
  });

  it("refuses the everyday stack, so school data never mixes with NextGen's", () => {
    expect(() => parseDayArgs([], { DATABASE_URL: "postgresql://postgres:postgres@127.0.0.1:54322/postgres" })).toThrow(/port 54422/);
  });

  it("refuses an address with no port and a second argument", () => {
    expect(() => parseDayArgs([], { DATABASE_URL: "postgresql://db.example.com/postgres" })).toThrow(/no port/);
    expect(() => parseDayArgs(["a", "b"], {})).toThrow(/Usage/);
  });

  it("ends a clean day with 'Problem report: none' and counts what was left out otherwise", () => {
    expect(problemLine({ problems: [], more: 0 })).toBe("Problem report: none");
    expect(problemLine({ problems: [{}, {}], more: 3 })).toBe("Problem report: 5 record(s) left out; the lines above name them");
  });
});
