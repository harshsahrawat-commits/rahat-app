import { describe, expect, it } from "vitest";
import { termsFor } from "@/lib/terms";
import { admitCopy } from "./copy";

/** Every string of the copy, functions called with sample values. */
function allStrings(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (typeof value === "function") return allStrings(value("8-B", 32, 35));
  if (value && typeof value === "object") return Object.values(value).flatMap(allStrings);
  return [];
}

describe("the 'Admit a child' words", () => {
  it("use the school's own words for Class and Section", () => {
    const grade = admitCopy(termsFor({ termForClass: "Grade", termForSection: "Division" }));
    const words = allStrings(grade);
    expect(words.some((s) => /\bGrade\b/.test(s))).toBe(true);
    expect(words.some((s) => /\bDivision\b/.test(s))).toBe(true);
    for (const s of words) expect(s, s).not.toMatch(/\b(Class|Classes|Section|Sections)\b/);
  });

  it("say how full a Section is, and that a full one can still be chosen", () => {
    const copy = admitCopy(termsFor({ termForClass: "Class", termForSection: "Section" }));
    expect(copy.admission.seats(32, 35)).toBe("32 of 35");
    expect(copy.admission.seats(1, null)).toBe("1 child");
    expect(copy.admission.full("8-B", 35, 35)).toBe(
      "8-B has 35 children and room for 35. Admitting this child makes it 36. You can still go ahead.",
    );
  });
});
