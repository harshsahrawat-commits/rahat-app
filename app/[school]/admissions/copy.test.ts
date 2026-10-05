import { describe, expect, it } from "vitest";
import { STATUSES } from "@/lib/admissions/applications";
import { termsFor } from "@/lib/terms";
import { applicationsCopy } from "./copy";

function allStrings(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (typeof value === "function") return allStrings((value as (a: number, b: number) => unknown)(2, 5));
  if (value && typeof value === "object") return Object.values(value).flatMap(allStrings);
  return [];
}

describe("the applications list's words", () => {
  it("use the school's own word for Class", () => {
    const words = allStrings(applicationsCopy(termsFor({ termForClass: "Grade", termForSection: "Division" })));
    expect(words.some((s) => /\bGrade\b/.test(s))).toBe(true);
    for (const s of words) expect(s, s).not.toMatch(/\b(Class|Classes|Section|Sections)\b/);
  });

  it("name every status and count plainly", () => {
    const copy = applicationsCopy(termsFor({ termForClass: "Class", termForSection: "Section" }));
    for (const s of STATUSES) expect(copy.statuses[s], s).toBeTruthy();
    expect(copy.statuses.submitted).toBe("New");
    expect(copy.count(1, 1)).toBe("1 application.");
    expect(copy.count(12, 12)).toBe("12 applications.");
    expect(copy.count(3, 12)).toBe("3 of 12 applications.");
    expect(copy.documents(0)).toBe("None");
    expect(copy.documents(3)).toBe("3 files");
  });
});
