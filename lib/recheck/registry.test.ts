// Holds the re-check registry to what can be raised: every "ask" row whose
// cards the database keeps has a change and steps recheck_cards accepts, a
// finder the migration defines and the Cover page's words for its buttons;
// every row worked out as it is read has a finder lib/recheck/dated-cards.ts
// exports and the words of lib/recheck/copy.ts for its buttons.
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { coverCopy } from "@/app/[school]/cover/copy";
import { DEFAULT_TERMS } from "@/lib/terms";
import { DATED_COPY } from "./copy";
import * as datedCards from "./dated-cards";
import { DATED_FLOWS } from "./dated";
import * as reachNotes from "./reach-notes";
import { RECHECKS, recheckFor } from "./registry";

const MIGRATION = readFileSync(path.join(__dirname, "../../supabase/migrations/20261121150000_recheck_covers_on_closed_days.sql"), "utf8");
const LAST_DAY = readFileSync(path.join(__dirname, "../../supabase/migrations/20261123120000_last_day_gives_back.sql"), "utf8");
const listIn = (constraint: string) => {
  const m = MIGRATION.match(new RegExp(`constraint ${constraint} check \\(([^\\n]+)\\)`));
  return [...(m?.[1] ?? "").matchAll(/'([a-z_]+)'/g)].map((x) => x[1]);
};

describe("the re-check registry", () => {
  it("registers each flow and change once", () => {
    const keys = RECHECKS.map((r) => `${r.flow}|${r.change}`);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("says where every card it asks for lives", () => {
    for (const r of RECHECKS.filter((x) => x.answer === "ask")) expect(["cards", "worked_out"]).toContain(r.record);
  });

  it("gives every card the database keeps a change and steps recheck_cards accepts, and the Cover page words for them", () => {
    const changes = listIn("recheck_cards_change_kind_check");
    const steps = listIn("recheck_cards_step_check");
    const words = coverCopy(DEFAULT_TERMS).recheck;
    expect(changes).toEqual(["day"]);
    expect(steps).toEqual(["call_off", "put_back"]);
    for (const r of RECHECKS.filter((x) => x.answer === "ask" && x.record === "cards")) {
      expect(changes).toContain(r.change);
      expect(r.owner).toBeTruthy();
      for (const step of [r.steps!.proposed, r.steps!.reverse].filter((s) => s !== null)) {
        expect(steps).toContain(step);
        expect(words.action[step as "call_off" | "put_back"]).toBeTruthy();
        expect(words.keep[step as "call_off" | "put_back"]).toBeTruthy();
      }
      const finder = r.finder.match(/^([a-z_]+)\(\)/)?.[1];
      expect(MIGRATION).toContain(`create or replace function public.${finder}(`);
    }
  });

  it("gives every card worked out as it is read a finder that exists, a Keep and words for its step, and no reverse", () => {
    const worked = RECHECKS.filter((x) => x.answer === "ask" && x.record === "worked_out");
    expect(worked.map((r) => r.flow)).toEqual(["meeting", "test", "exam"]);
    expect(worked.map((r) => r.flow)).toEqual([...DATED_FLOWS]);
    for (const r of worked) {
      const finder = r.finder.match(/^([A-Za-z]+)\(\)/)?.[1] ?? "";
      expect(typeof (datedCards as Record<string, unknown>)[finder]).toBe("function");
      expect(r.owner).toBeTruthy();
      expect(r.steps!.reverse).toBeNull();
      expect(DATED_COPY.keep[r.flow as keyof typeof DATED_COPY.keep]).toBeTruthy();
      expect(DATED_COPY.action[r.steps!.proposed as "cancel_days" | "move"]).toBeTruthy();
    }
  });

  it("gives every note a finder that exists, an owner and its words, and nothing to answer", () => {
    const notes = RECHECKS.filter((x) => x.answer === "note" && x.change === "day");
    expect(notes.map((r) => r.flow)).toEqual(["notice"]);
    for (const r of notes) {
      const finder = r.finder.match(/^([A-Za-z]+)\(\)/)?.[1] ?? "";
      expect(typeof (datedCards as Record<string, unknown>)[finder]).toBe("function");
      expect(r.owner).toBeTruthy();
      expect(r.steps).toBeUndefined();
      expect(r.record).toBeUndefined();
      expect(DATED_COPY[r.flow as "notice"].action).toBeTruthy();
    }
  });

  it("asks whoever arranges a cover when its day closes, and only recounts what Rahat counts", () => {
    expect(recheckFor("cover", "day")).toMatchObject({ answer: "ask", steps: { proposed: "call_off", reverse: "put_back" } });
    expect(RECHECKS.filter((r) => r.answer === "recount").every((r) => r.owner === null && r.steps === undefined)).toBe(true);
  });

  it("tells the admin what stands on a person after their last day, and what came back, from the migration that reads it (#921)", () => {
    const person = RECHECKS.filter((x) => x.change === "person");
    expect(person.map((r) => r.flow)).toEqual(["cover", "meeting", "leave application", "request", "department work", "what a last day ended"]);
    for (const r of person) {
      expect(r.answer).toBe("note");
      expect(r.owner).toBe("the school's admin");
      expect(r.steps).toBeUndefined();
      const finder = r.finder.match(/^([a-z_]+)\(\), migration 20261123120000/)?.[1] ?? "";
      expect(LAST_DAY).toContain(`create or replace function public.${finder}(`);
    }
  });

  it("tells a meeting's organiser when a group it invites closes, and recounts whom it invites (C4)", () => {
    const group = RECHECKS.filter((x) => x.change === "group");
    expect(group.map((r) => [r.flow, r.answer])).toEqual([
      ["meeting", "note"],
      ["whom a meeting invites", "recount"],
    ]);
    const finder = group[0]!.finder.match(/^([A-Za-z]+)\(\)/)?.[1] ?? "";
    expect(typeof (reachNotes as Record<string, unknown>)[finder]).toBe("function");
    expect(group[0]!.owner).toBeTruthy();
    expect(DATED_COPY.reach.action).toBeTruthy();
  });
});
