import { describe, expect, it } from "vitest";
import { choicesFor, isFree, kindFor, suggestCovers, type CoverCandidate, type CoverNeed, type CoverRules } from "./suggest";

// Rahat's order of suggestion for cover (the owner's decision 5a of 15
// November 2026): free that period, then knows the class, then fewest covers
// this month; at most two a day; never the principal, unless the school says
// "only when nobody else is free".

const RULES: CoverRules = { maxADay: 2, principal: "never", order: "knows_the_class" };

function person(id: string, over: Partial<CoverCandidate> = {}): CoverCandidate {
  return {
    staffId: id,
    name: id,
    isPrincipal: false,
    busy: new Set(),
    away: new Set(),
    sections: new Set(),
    subjects: new Set(),
    coversThisMonth: 0,
    coversThatDay: 0,
    ...over,
  };
}

function need(lessonId: string, periodId: string, over: Partial<CoverNeed> = {}): CoverNeed {
  return { lessonId, periodId, startsAt: periodId === "p1" ? "08:00" : periodId === "p2" ? "08:40" : "09:20", teacherId: "sharma", sectionIds: ["3a"], subjectId: "english", ...over };
}

describe("isFree", () => {
  it("is free when not teaching, not covering and not away in that period", () => {
    expect(isFree(person("a"), "p1")).toBe(true);
    expect(isFree(person("a", { busy: new Set(["p1"]) }), "p1")).toBe(false);
    expect(isFree(person("a", { away: "all" }), "p1")).toBe(false);
    expect(isFree(person("a", { away: new Set(["p2"]) }), "p1")).toBe(true);
    expect(isFree(person("a", { away: new Set(["p1"]) }), "p1")).toBe(false);
  });
});

describe("kindFor", () => {
  it("is a substitute only for someone who teaches the subject", () => {
    expect(kindFor(person("a", { subjects: new Set(["english"]) }), { subjectId: "english" })).toBe("substitute");
    expect(kindFor(person("a", { sections: new Set(["3a"]) }), { subjectId: "english" })).toBe("supervision");
  });
});

describe("suggestCovers", () => {
  it("puts forward only someone free that period, never the absent teacher", () => {
    const got = suggestCovers(
      [need("l1", "p1")],
      [person("sharma"), person("busy", { busy: new Set(["p1"]), sections: new Set(["3a"]) }), person("free")],
      RULES,
    );
    expect(got.get("l1")).toEqual({ staffId: "free", kind: "supervision", reason: { knows: null, coversThisMonth: 0 } });
  });

  it("then someone who teaches that Section, then that subject, before anyone else", () => {
    const people = [
      person("nobody"),
      person("subject", { subjects: new Set(["english"]) }),
      person("section", { sections: new Set(["3a"]) }),
    ];
    expect(suggestCovers([need("l1", "p1")], people, RULES).get("l1")).toMatchObject({
      staffId: "section",
      kind: "supervision",
      reason: { knows: "section", sectionId: "3a" },
    });
    const noSection = people.filter((p) => p.staffId !== "section");
    expect(suggestCovers([need("l1", "p1")], noSection, RULES).get("l1")).toMatchObject({
      staffId: "subject",
      kind: "substitute",
      reason: { knows: "subject" },
    });
  });

  it("prefers someone who knows both the Section and the subject", () => {
    const people = [person("section", { sections: new Set(["3a"]) }), person("both", { sections: new Set(["3a"]), subjects: new Set(["english"]) })];
    expect(suggestCovers([need("l1", "p1")], people, RULES).get("l1")?.staffId).toBe("both");
  });

  it("among equals, whoever covered least this month, then by name", () => {
    const people = [person("b", { coversThisMonth: 3 }), person("c", { coversThisMonth: 1 }), person("a", { coversThisMonth: 1 })];
    expect(suggestCovers([need("l1", "p1")], people, RULES).get("l1")).toEqual({
      staffId: "a",
      kind: "supervision",
      reason: { knows: null, coversThisMonth: 1 },
    });
  });

  it("puts the fewest covers first when the school chose that order", () => {
    const people = [person("knows", { sections: new Set(["3a"]), coversThisMonth: 4 }), person("fresh", { coversThisMonth: 0 })];
    expect(suggestCovers([need("l1", "p1")], people, RULES).get("l1")?.staffId).toBe("knows");
    expect(suggestCovers([need("l1", "p1")], people, { ...RULES, order: "fewest_covers" }).get("l1")?.staffId).toBe("fresh");
  });

  it("never puts one person forward for two classes in one period", () => {
    const got = suggestCovers(
      [need("l1", "p1"), need("l2", "p1", { teacherId: "rao", sectionIds: ["5b"] })],
      [person("a", { sections: new Set(["3a", "5b"]) }), person("b")],
      RULES,
    );
    expect(got.get("l1")?.staffId).toBe("a");
    expect(got.get("l2")?.staffId).toBe("b");
  });

  it("keeps to the most covers a day, counting covers already confirmed and those suggested earlier in the day", () => {
    const a = person("a", { sections: new Set(["3a"]), coversThatDay: 1 });
    const got = suggestCovers([need("l1", "p1"), need("l2", "p2"), need("l3", "p3")], [a], RULES);
    expect(got.get("l1")?.staffId).toBe("a");
    expect(got.get("l2")).toBeNull();
    expect(got.get("l3")).toBeNull();
    const more = suggestCovers([need("l1", "p1"), need("l2", "p2"), need("l3", "p3")], [a], { ...RULES, maxADay: 3 });
    expect([...more.values()].map((s) => s?.staffId ?? null)).toEqual(["a", "a", null]);
  });

  it("counts a cover suggested earlier towards the month, so the next goes to someone else", () => {
    const got = suggestCovers([need("l1", "p1"), need("l2", "p2")], [person("a"), person("b")], RULES);
    expect(got.get("l1")?.staffId).toBe("a");
    expect(got.get("l2")?.staffId).toBe("b");
  });

  it("takes the periods in the order the day runs, whatever order they came in", () => {
    const got = suggestCovers([need("late", "p3"), need("early", "p1")], [person("a", { coversThatDay: 1 })], RULES);
    expect(got.get("early")?.staffId).toBe("a");
    expect(got.get("late")).toBeNull();
  });

  it("never suggests the principal by default, and only when nobody else is free if the school says so", () => {
    const head = person("head", { isPrincipal: true, sections: new Set(["3a"]) });
    expect(suggestCovers([need("l1", "p1")], [head], RULES).get("l1")).toBeNull();
    expect(suggestCovers([need("l1", "p1")], [head], { ...RULES, principal: "last" }).get("l1")?.staffId).toBe("head");
    expect(suggestCovers([need("l1", "p1")], [head, person("other")], { ...RULES, principal: "last" }).get("l1")?.staffId).toBe("other");
  });

  it("suggests nobody when nobody is free", () => {
    expect(suggestCovers([need("l1", "p1")], [person("a", { away: "all" })], RULES).get("l1")).toBeNull();
  });
});

describe("choicesFor", () => {
  const people = [
    person("sharma"),
    person("busy", { busy: new Set(["p1"]) }),
    person("full", { coversThatDay: 2, sections: new Set(["3a"]) }),
    person("head", { isPrincipal: true, sections: new Set(["3a"]), subjects: new Set(["english"]) }),
    person("teacher", { subjects: new Set(["english"]) }),
  ];

  it("lists everyone free that period, best first, the full ones marked, and never the principal while the school's setting says never (Mrs Rao arranging Period 3 for 3-A does not see Mrs Kapoor)", () => {
    const got = choicesFor(need("l1", "p1"), people, RULES);
    expect(got.map((c) => [c.staffId, c.kind, c.full, c.isPrincipal])).toEqual([
      ["full", "supervision", true, false],
      ["teacher", "substitute", false, false],
    ]);
  });

  it("with the setting on, the principal appears last, after everyone else who is free, though she knows 3-A and the subject best", () => {
    const got = choicesFor(need("l1", "p1"), people, { ...RULES, principal: "last" });
    expect(got.map((c) => [c.staffId, c.kind, c.full, c.isPrincipal])).toEqual([
      ["full", "supervision", true, false],
      ["teacher", "substitute", false, false],
      ["head", "substitute", false, true],
    ]);
  });

  it("keeps the principal who already covers the period, whatever the setting now says, so the page still shows who it is", () => {
    const head = person("head", { isPrincipal: true, busy: new Set(["p1"]) });
    expect(choicesFor(need("l1", "p1"), [head, person("teacher")], RULES, "head").map((c) => c.staffId)).toEqual(["teacher", "head"]);
    expect(choicesFor(need("l1", "p1"), [head, person("teacher")], RULES).map((c) => c.staffId)).toEqual(["teacher"]);
  });

  it("keeps whoever covers the period now, though their own cover makes them look busy", () => {
    const now = person("now", { busy: new Set(["p1"]) });
    expect(choicesFor(need("l1", "p1"), [now], RULES).map((c) => c.staffId)).toEqual([]);
    expect(choicesFor(need("l1", "p1"), [now], RULES, "now").map((c) => c.staffId)).toEqual(["now"]);
  });
});
