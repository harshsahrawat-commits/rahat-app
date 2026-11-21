// Holds the re-check registry to what the database can raise: every "ask"
// row's change and steps are ones recheck_cards accepts, its finder is a
// function the migration defines, and the Cover page has words for its
// buttons.
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { coverCopy } from "@/app/[school]/cover/copy";
import { DEFAULT_TERMS } from "@/lib/terms";
import { RECHECKS, recheckFor } from "./registry";

const MIGRATION = readFileSync(path.join(__dirname, "../../supabase/migrations/20261121150000_recheck_covers_on_closed_days.sql"), "utf8");
const listIn = (constraint: string) => {
  const m = MIGRATION.match(new RegExp(`constraint ${constraint} check \\(([^\\n]+)\\)`));
  return [...(m?.[1] ?? "").matchAll(/'([a-z_]+)'/g)].map((x) => x[1]);
};

describe("the re-check registry", () => {
  it("registers each flow and change once", () => {
    const keys = RECHECKS.map((r) => `${r.flow}|${r.change}`);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("gives every card it asks for a change and steps recheck_cards accepts, and the Cover page words for them", () => {
    const changes = listIn("recheck_cards_change_kind_check");
    const steps = listIn("recheck_cards_step_check");
    const words = coverCopy(DEFAULT_TERMS).recheck;
    expect(changes).toEqual(["day"]);
    expect(steps).toEqual(["call_off", "put_back"]);
    for (const r of RECHECKS.filter((x) => x.answer === "ask")) {
      expect(changes).toContain(r.change);
      expect(r.owner).toBeTruthy();
      for (const step of [r.steps!.proposed, r.steps!.reverse].filter((s) => s !== null)) {
        expect(steps).toContain(step);
        expect(words.action[step]).toBeTruthy();
        expect(words.keep[step]).toBeTruthy();
      }
      const finder = r.finder.match(/^([a-z_]+)\(\)/)?.[1];
      expect(MIGRATION).toContain(`create or replace function public.${finder}(`);
    }
  });

  it("asks whoever arranges a cover when its day closes, and only recounts what Rahat counts", () => {
    expect(recheckFor("cover", "day")).toMatchObject({ answer: "ask", steps: { proposed: "call_off", reverse: "put_back" } });
    expect(RECHECKS.filter((r) => r.answer === "recount").every((r) => r.owner === null && r.steps === undefined)).toBe(true);
  });
});
