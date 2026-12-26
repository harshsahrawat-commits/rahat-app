import { describe, expect, it } from "vitest";
import { COLLECT_HINTS, COLLECT_WORDS, collectRefusal, emptiesTheLists, isCollectHint, isIdCheck, type Collection } from "./collect";

/**
 * Early collection's words (docs/early-collection.md): what each of the
 * school's rules tells the office and the family, how a collection reads on
 * the child's record and on the class attendance page, and the words for
 * each refusal the database names.
 */

const COLLECTION: Collection = {
  id: "c1",
  collectedOn: "2026-12-22",
  // 11:42 am in India.
  collectedAt: "2026-12-22T06:12:00Z",
  collectorName: "Rajesh Kumar",
  collectorRelation: "Father",
  idChecked: "parent_card",
  recordedBy: "Mrs Gupta",
  inErrorAt: null,
  inErrorBy: null,
};

describe("what each rule says about Aarav", () => {
  it("says early collection is off until the school names who may collect", () => {
    expect(COLLECT_WORDS.rule(null, "Aarav")).toBe(
      "Early collection is off at this school until it names who may collect a child, so nobody can be recorded as collecting Aarav early.",
    );
  });

  it("names the parents alone, the family's list or the office's list", () => {
    expect(COLLECT_WORDS.rule("parents_only", "Aarav")).toBe("Only Aarav's parents may collect Aarav early at this school.");
    expect(COLLECT_WORDS.rule("family_list", "Aarav")).toBe("Aarav's parents may collect Aarav early, and so may the people the family lists here.");
    expect(COLLECT_WORDS.rule("office_list", "Aarav")).toBe("Aarav's parents may collect Aarav early, and so may the people the office lists here.");
  });
});

describe("how a collection reads", () => {
  it("says when, by whom, which ID and who checked it, in India's time", () => {
    expect(COLLECT_WORDS.collected(COLLECTION)).toBe("Collected at 11:42 am by Rajesh Kumar (father). School parent ID card checked by Mrs Gupta.");
    expect(COLLECT_WORDS.collected({ ...COLLECTION, collectorRelation: null, idChecked: "photo_id" })).toBe(
      "Collected at 11:42 am by Rajesh Kumar. Another photo ID checked by Mrs Gupta.",
    );
  });

  it("shows the class attendance page only the time Aarav left, never who took him", () => {
    expect(COLLECT_WORDS.leftEarly(COLLECTION.collectedAt)).toBe("Left early at 11:42 am");
  });

  it("names who said a collection was a wrong entry", () => {
    expect(COLLECT_WORDS.inError("Mrs Gupta")).toBe("Recorded in error, Mrs Gupta said so.");
    expect(COLLECT_WORDS.inError(null)).toBe("Recorded in error.");
  });
});

describe("the database's refusals in words", () => {
  it("has words for every hint the database names, and knows no others", () => {
    for (const hint of COLLECT_HINTS) expect(collectRefusal(hint, "Aarav")).toMatch(/\w/);
    expect(isCollectHint("parents_only")).toBe(true);
    expect(isCollectHint("anyone")).toBe(false);
    expect(isCollectHint(null)).toBe(false);
  });

  it("knows the two IDs the office checks and no other", () => {
    expect(isIdCheck("parent_card")).toBe(true);
    expect(isIdCheck("photo_id")).toBe(true);
    expect(isIdCheck("ration_card")).toBe(false);
  });
});

describe("when changing who may collect takes everyone off the lists", () => {
  it("asks first when the admin moves from Family list or Office list to any other choice, Off included, and never on saving the same choice again or from Off or Parents only", () => {
    const choices = [null, "parents_only", "family_list", "office_list"] as const;
    const asked = choices.flatMap((from) => choices.filter((to) => emptiesTheLists(from, to)).map((to) => `${from ?? "off"} to ${to ?? "off"}`));
    expect(asked).toEqual([
      "family_list to off",
      "family_list to parents_only",
      "family_list to office_list",
      "office_list to off",
      "office_list to parents_only",
      "office_list to family_list",
    ]);
  });
});
