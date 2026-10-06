import { describe, expect, it } from "vitest";
import { termsFor } from "@/lib/terms";
import { acceptCopy } from "./copy";

function allStrings(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (typeof value === "function") {
    for (const args of [["Anika Test", "both", "4-A"], ["mother", "Aarav Test", "4-A"], [3, 40]]) {
      try {
        return allStrings((value as (...a: unknown[]) => unknown)(...args));
      } catch {
        // try the next shape
      }
    }
    return [];
  }
  if (value && typeof value === "object") return Object.values(value).flatMap(allStrings);
  return [];
}

describe("accepting an application's words", () => {
  it("use the school's own words for Class and Section", () => {
    const words = allStrings(acceptCopy(termsFor({ termForClass: "Grade", termForSection: "Division" })));
    expect(words.some((s) => /\bGrade\b/.test(s))).toBe(true);
    expect(words.some((s) => /\bDivision\b/.test(s))).toBe(true);
    for (const s of words) expect(s, s).not.toMatch(/\b(Class|Classes|Section|Sections)\b/);
  });

  it("say which parent the school already has, and who gets the sign-in", () => {
    const copy = acceptCopy(termsFor({ termForClass: "Class", termForSection: "Section" }));
    expect(copy.family.known("Pooja Parent Test", "both")).toBe("Pooja Parent Test is already on the school's records, with the same email and mobile.");
    expect(copy.family.known("Pooja Parent Test", "phone")).toBe("Pooja Parent Test is already on the school's records, with the same mobile.");
    expect(copy.family.parentOf("mother", "Aarav Test", "4-A")).toBe("Mother of Aarav Test (4-A)");
    expect(copy.family.parentOf(null, "Aarav Test", null)).toBe("Parent of Aarav Test");
    expect(copy.signInNote("Pooja Parent Test", "parent@dev-school.test")).toBe(
      "Pooja Parent Test then gets a Rahat sign-in for parent@dev-school.test, as the family chose on the form, and an email saying how to sign in.",
    );
    expect(copy.signInJoins("Pooja Parent Test")).toBe(
      "Pooja Parent Test already signs in to Rahat, so this child is added to that sign-in, and they get an email saying so.",
    );
  });
});
