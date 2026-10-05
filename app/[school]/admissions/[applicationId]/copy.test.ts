import { describe, expect, it } from "vitest";
import { termsFor } from "@/lib/terms";
import { applicationCopy } from "./copy";

function allStrings(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (typeof value === "function") {
    for (const arg of ["8 years 2 months", 2]) {
      try {
        return allStrings((value as (a: unknown) => unknown)(arg));
      } catch {
        // try the next shape
      }
    }
    return [];
  }
  if (value && typeof value === "object") return Object.values(value).flatMap(allStrings);
  return [];
}

describe("an application page's words", () => {
  it("use the school's own word for Class", () => {
    const words = allStrings(applicationCopy(termsFor({ termForClass: "Grade", termForSection: "Division" })));
    expect(words.some((s) => /\bGrade\b/.test(s))).toBe(true);
    for (const s of words) expect(s, s).not.toMatch(/\b(Class|Classes|Section|Sections)\b/);
  });

  it("say what each decision does before it happens", () => {
    const copy = applicationCopy(termsFor({ termForClass: "Class", termForSection: "Section" }));
    expect(copy.decide.decline.hint).toMatch(/plain email/);
    expect(copy.decide.offer.hint).toMatch(/email that a seat has opened/);
    expect(copy.decide.withdraw.hint).toMatch(/No email is sent/);
    expect(copy.decide.done.emailed("ritika@example.test")).toBe("Done. Email sent to ritika@example.test.");
    expect(copy.history.testResult(null)).toBe("Test result cleared");
  });
});
