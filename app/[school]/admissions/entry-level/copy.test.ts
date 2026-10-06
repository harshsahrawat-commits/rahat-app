import { describe, expect, it } from "vitest";
import { STEPS } from "@/lib/admissions/entry-scheme-rules";
import { termsFor } from "@/lib/terms";
import { entryLevelCopy } from "./copy";

function allStrings(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (typeof value === "function") return allStrings(value("4-A", 3, 7));
  if (Array.isArray(value)) return value.flatMap(allStrings);
  if (value && typeof value === "object") return Object.values(value).flatMap(allStrings);
  return [];
}

describe("the entry-level set-up words (docs/admissions.md, step 13)", () => {
  it("use the school's own words for Class and Section", () => {
    const words = allStrings(entryLevelCopy(termsFor({ termForClass: "Grade", termForSection: "Division" })));
    expect(words.some((s) => /\bGrade\b/.test(s))).toBe(true);
    for (const s of words) expect(s, s).not.toMatch(/\b(Class|Classes|Section|Sections)\b/);
  });

  it("name every step of Delhi's schedule, and keep Rahat's calm voice", () => {
    const copy = entryLevelCopy(termsFor({ termForClass: "Class", termForSection: "Section" }));
    for (const s of STEPS) expect(copy.schedule.steps[s.code], s.code).toBeTruthy();
    for (const s of allStrings(copy)) expect(s, s).not.toMatch(/!|’|\bAI\b/);
    expect(copy.seats.split(10, 30)).toBe("10 to the Directorate's lottery (a quarter), 30 open seats");
  });
});
