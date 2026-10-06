import { describe, expect, it } from "vitest";
import { REASONS } from "@/lib/admissions/entry-claim-checks";
import { termsFor } from "@/lib/terms";
import { claimsCopy } from "./copy";

function allStrings(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (typeof value === "function") return allStrings(value("4-A", 3, 7));
  if (Array.isArray(value)) return value.flatMap(allStrings);
  if (value && typeof value === "object") return Object.values(value).flatMap(allStrings);
  return [];
}

describe("the claims page's words (docs/admissions.md, step 15)", () => {
  it("use the school's own words for Class and Section", () => {
    const words = allStrings(claimsCopy(termsFor({ termForClass: "Grade", termForSection: "Division" })));
    expect(words.some((s) => /\bGrade\b/.test(s))).toBe(true);
    for (const s of words) expect(s, s).not.toMatch(/\b(Class|Classes|Section|Sections)\b/);
  });

  it("say every reason for refusing, keep Rahat's calm voice, and claim no AI", () => {
    const copy = claimsCopy(termsFor({ termForClass: "Class", termForSection: "Section" }));
    for (const r of REASONS) expect(copy.reasons[r], r).toBeTruthy();
    for (const s of allStrings(copy)) expect(s, s).not.toMatch(/!|’|\bAI\b/);
    expect(copy.run.done(3, 1, 1)).toBe("Done: 3 accepted and 1 refused by Rahat's records; 1 claim is left for you.");
  });
});
