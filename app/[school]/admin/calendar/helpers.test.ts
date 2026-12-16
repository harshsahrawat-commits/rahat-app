import { describe, expect, it } from "vitest";
import { classRuns, countGroups, listInWords, monthInWords, tellAfterChange } from "./helpers";

const CLASSES = ["Nursery", "LKG", "UKG", "Class I", "Class II", "Class X", "Class XI", "Class XII"].map((name, i) => ({
  id: `c${i}`,
  name,
}));

describe("the Calendar page's words about Classes", () => {
  it("joins a list the way a sentence does", () => {
    expect(listInWords([])).toBe("");
    expect(listInWords(["Nursery"])).toBe("Nursery");
    expect(listInWords(["Nursery", "Class X"])).toBe("Nursery and Class X");
    expect(listInWords(["Nursery to UKG", "Class X", "Class XII"])).toBe("Nursery to UKG, Class X and Class XII");
  });

  it("names chosen Classes as runs of neighbours in the school's order", () => {
    expect(classRuns(new Set(["c0", "c1", "c2"]), CLASSES)).toEqual(["Nursery to UKG"]);
    expect(classRuns(new Set(["c7", "c5"]), CLASSES)).toEqual(["Class X", "Class XII"]);
    expect(classRuns(new Set(["c0", "c2", "c3", "c7"]), CLASSES)).toEqual(["Nursery", "UKG to Class I", "Class XII"]);
    expect(classRuns(new Set(), CLASSES)).toEqual([]);
    // A Class no longer in the list is left out rather than named wrongly.
    expect(classRuns(new Set(["gone"]), CLASSES)).toEqual([]);
  });

  it("groups neighbouring Classes with the same count of school days", () => {
    const counts: Record<string, number> = { c0: 198, c1: 198, c2: 198, c3: 221, c4: 221, c5: 214, c6: 221, c7: 214 };
    expect(countGroups(CLASSES, (id) => counts[id]!)).toEqual([
      { classes: "Nursery to UKG", n: 198 },
      { classes: "Class I to Class II", n: 221 },
      { classes: "Class X", n: 214 },
      { classes: "Class XI", n: 221 },
      { classes: "Class XII", n: 214 },
    ]);
    expect(countGroups([], () => 0)).toEqual([]);
  });

  it("names a month", () => {
    expect(monthInWords("2026-11")).toBe("November 2026");
    expect(monthInWords("2027-03")).toBe("March 2027");
  });
});

describe("What the Calendar page says after the admin removes a day", () => {
  const today = "2026-10-30";
  const day = (startsOn: string) => ({
    kind: "closed",
    name: "Diwali break",
    startsOn,
    endsOn: startsOn,
    wholeSchool: true,
    classLevelIds: [],
  });

  it("asks to tell staff and families when the removed day is in the next seven days", () => {
    expect(tellAfterChange("d1", day("2026-11-02"), null, true, CLASSES, today)).not.toBeNull();
  });

  it("asks nothing for a removed day further ahead, so the page says the day was removed instead", () => {
    expect(tellAfterChange("d1", day("2026-12-20"), null, true, CLASSES, today)).toBeNull();
  });
});
