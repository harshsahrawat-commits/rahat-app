import { describe, expect, it } from "vitest";
import { termsFor } from "@/lib/terms";
import { applyCopy } from "./copy";

function allStrings(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (typeof value === "function") {
    const fn = value as (...args: unknown[]) => unknown;
    // Every word-builder takes strings or numbers; try the shapes they use.
    for (const args of [["8-B", "2026-27", "Sunrise"], [36, 48, "31 Mar 2026"], [1, 6]]) {
      try {
        return allStrings(fn(...args));
      } catch {
        // try the next shape
      }
    }
    return [];
  }
  if (Array.isArray(value)) return value.flatMap(allStrings);
  if (value && typeof value === "object") return Object.values(value).flatMap(allStrings);
  return [];
}

describe("the admission form's words", () => {
  it("use the school's own word for Class", () => {
    const words = allStrings(applyCopy(termsFor({ termForClass: "Grade", termForSection: "Division" })));
    expect(words.some((s) => /\bGrade\b/.test(s))).toBe(true);
    for (const s of words) expect(s, s).not.toMatch(/\b(Class|Classes|Section|Sections)\b/);
  });

  it("say why a Class opens the waiting list, and what each problem means", () => {
    const copy = applyCopy(termsFor({ termForClass: "Class", termForSection: "Section" }));
    expect(copy.klass.reasons.full).toMatch(/at capacity right now/);
    expect(copy.klass.ageRule(36, 48, "31 Mar 2026")).toBe("For children 3 years to under 4 years on 31 Mar 2026.");
    expect(copy.klass.ageRule(60, null, "31 Mar 2026")).toBe("For children 5 years or older on 31 Mar 2026.");
    expect(copy.child.ageOutside("Nursery", 30)).toContain("relax the age by up to 30 days");
    expect(copy.child.ageOutside("Nursery", 0)).not.toContain("relax");
    for (const words of Object.values(copy.problems)) expect(words).toMatch(/\.$/);
  });

  it("promise nothing the form does not do yet", () => {
    const words = allStrings(applyCopy(termsFor({ termForClass: "Class", termForSection: "Section" }))).join(" ");
    expect(words).not.toMatch(/\bsoon\b|access code/i);
  });

  it("tell the parent, before the yes, that the public list shows a claim the school does not accept and the child's place in a draw of lots", () => {
    const line = applyCopy(termsFor({ termForClass: "Class", termForSection: "Section" })).finish.dataUse.published;
    expect(line).toContain("even a claim the school does not accept");
    expect(line).toContain("draw of lots held on screen");
    // A school that fills its seats by lottery alone gives no points, so points are never promised.
    expect(line).toContain("any points");
  });
});
