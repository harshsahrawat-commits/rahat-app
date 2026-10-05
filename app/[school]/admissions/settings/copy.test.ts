import { describe, expect, it } from "vitest";
import { CLASS_STATES } from "@/lib/admissions/settings";
import { termsFor } from "@/lib/terms";
import { admissionsSettingsCopy } from "./copy";

function allStrings(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (typeof value === "function") {
    try {
      return allStrings(value("8-B", 2, 35));
    } catch {
      return allStrings(value(["Science", "Commerce"]));
    }
  }
  if (Array.isArray(value)) return value.flatMap(allStrings);
  if (value && typeof value === "object") return Object.values(value).flatMap(allStrings);
  return [];
}

describe("the admissions settings words", () => {
  it("use the school's own words for Class and Section", () => {
    const words = allStrings(admissionsSettingsCopy(termsFor({ termForClass: "Grade", termForSection: "Division" })));
    expect(words.some((s) => /\bGrade\b/.test(s))).toBe(true);
    for (const s of words) expect(s, s).not.toMatch(/\b(Class|Classes|Section|Sections)\b/);
  });

  it("name every state a Class can be in, and say what it means", () => {
    const copy = admissionsSettingsCopy(termsFor({ termForClass: "Class", termForSection: "Section" }));
    for (const state of CLASS_STATES) {
      expect(copy.classes.states[state], state).toBeTruthy();
      expect(copy.classes.stateHelp[state], state).toBeTruthy();
    }
    expect(copy.classes.states.needs_seats).toBe("Waiting list until seats are set");
    expect(copy.classes.seats(2, 80, 3)).toBe("3 of 80 seats taken");
    expect(copy.classes.seats(0, null, 0)).toBe("No Sections in this session");
  });
});
