import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { clubsCopy } from "../copy";

/** The sentences of the page Club choices that say what a press costs, or count people. */
const { round } = clubsCopy().choices;

describe("what the page Club choices tells the admin", () => {
  it("Aarav and his sister Meera, whose one mother is not on Rahat, are two children's families, never two families", () => {
    expect(round.notOnRahat(1)).toBe("1 child's family isn't on Rahat yet.");
    expect(round.notOnRahat(2)).toBe("2 children's families aren't on Rahat yet.");
  });

  it("before Anita stops asking she reads that the choices already made can't be used, and that every family would be asked again", () => {
    for (const over of [false, true]) {
      expect(round.stopQuestion(over)).toMatch(/^Stop /);
      expect(round.stopQuestion(over)).toContain("can't be used");
      expect(round.stopQuestion(over)).toContain("stays in the clubs they are in");
      expect(round.stopQuestion(over)).toContain("ask every family again");
    }
    expect(round.stopQuestion(false)).toContain("no longer choose");
    // Choosing is over already, so that is no longer something the press does.
    expect(round.stopQuestion(true)).not.toContain("no longer choose");
  });

  it("a refused last day is gone when Anita cancels, so the question about stopping never opens with it", () => {
    // A SOURCE SCAN: the two share one save, and only a real browser shows the leak.
    const src = readFileSync(join(process.cwd(), "app/[school]/admin/clubs/choices/RoundPanel.tsx"), "utf8");
    const move = src.slice(src.indexOf("\nfunction Move("));
    expect(move.match(/const cancel = \(\) => \{[\s\S]*?\n  \};/)?.[0]).toMatch(/action\.setError\(null\)/);
  });
});
