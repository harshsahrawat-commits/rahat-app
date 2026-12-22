import { describe, expect, it } from "vitest";
import { onlyThisPlan } from "./this-plan";

describe("a child's fee page shows only this session's plan", () => {
  const child = {
    name: "Kabir",
    choices: [
      { id: "c1", headId: "transport-this-year", choice: "Band 2" },
      { id: "c2", headId: "transport-last-year", choice: "Band 2" },
    ],
    concessions: [
      { id: "k1", concessionId: "sibling-this-year" },
      { id: "k2", concessionId: "sibling-last-year" },
    ],
  };

  it("Kabir's Band 2 and sibling concession of last year's plan are not listed on this year's page", () => {
    const shown = onlyThisPlan(child, { heads: [{ id: "transport-this-year" }], concessions: [{ id: "sibling-this-year" }] });
    expect(shown.choices.map((c) => c.id)).toEqual(["c1"]);
    expect(shown.concessions.map((c) => c.id)).toEqual(["k1"]);
    expect(shown.name).toBe("Kabir");
  });

  it("a session with no plan yet lists none of his choices or concessions", () => {
    const shown = onlyThisPlan(child, null);
    expect(shown.choices).toEqual([]);
    expect(shown.concessions).toEqual([]);
  });
});
