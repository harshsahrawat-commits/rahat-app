import { describe, expect, it } from "vitest";
import { termsFor } from "@/lib/terms";
import { posterCopy } from "./copy";

function allStrings(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (typeof value === "function") return allStrings((value as (s: string) => unknown)("app.userahat.com/apply/sunrise"));
  if (value && typeof value === "object") return Object.values(value).flatMap(allStrings);
  return [];
}

describe("the QR poster's words", () => {
  it("use the school's own word for Class", () => {
    const words = allStrings(posterCopy(termsFor({ termForClass: "Grade", termForSection: "Division" })));
    expect(words.some((s) => /\bGrade\b/.test(s))).toBe(true);
    for (const s of words) expect(s, s).not.toMatch(/\b(Class|Classes|Section|Sections)\b/);
  });

  it("say where the code goes, and that it keeps working", () => {
    const copy = posterCopy(termsFor({ termForClass: "Class", termForSection: "Section" }));
    expect(copy.address("app.userahat.com/apply/sunrise")).toBe(
      "The code opens app.userahat.com/apply/sunrise. Your school's web address doesn't change, so a printed poster keeps working.",
    );
    expect(copy.poster.title).toBe("Apply for admission");
  });
});
