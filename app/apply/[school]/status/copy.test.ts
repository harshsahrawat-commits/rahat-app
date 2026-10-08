import { describe, expect, it } from "vitest";
import { questionsCopy } from "@/app/[school]/admissions/entry-level/questions/copy";
import { termsFor } from "@/lib/terms";
import { statusCopy } from "./copy";

/** Each phrase, the functions called with each shape of argument they take. */
const TRIES: unknown[][] = [["8 Oct 2026"], ["Nursery", "2027-28"], ["general", 3], [3, 1], [true], ["23 Jan 2027", "3 Feb 2027"], ["no_proof"]];

function allStrings(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (typeof value === "function") {
    return TRIES.flatMap((args) => {
      try {
        const said = (value as (...a: unknown[]) => unknown)(...args);
        return typeof said === "string" ? [said] : [];
      } catch {
        return [];
      }
    });
  }
  if (Array.isArray(value)) return value.flatMap(allStrings);
  if (value && typeof value === "object") return Object.values(value).flatMap(allStrings);
  return [];
}

describe("the words of an application's own page and the office's Questions page (docs/admissions.md, step 18)", () => {
  for (const [name, copyOf] of [
    ["status page", statusCopy],
    ["Questions page", questionsCopy],
  ] as const) {
    it(`${name}: uses the school's own words for Class and Section`, () => {
      const words = allStrings(copyOf(termsFor({ termForClass: "Grade", termForSection: "Division" })));
      expect(words.some((s) => /\bGrades?\b/.test(s))).toBe(true);
      for (const s of words) expect(s, s).not.toMatch(/\b(Class|Classes|Section|Sections)\b/);
    });

    it(`${name}: keeps Rahat's calm voice and claims no AI`, () => {
      for (const s of allStrings(copyOf(termsFor({ termForClass: "Class", termForSection: "Section" })))) expect(s, s).not.toMatch(/!|’|\bAI\b/);
    });
  }

  it("says how an application stands, and a place on each list", () => {
    const copy = statusCopy(termsFor({ termForClass: "Class", termForSection: "Section" }));
    expect(copy.view.status.submitted("5 Dec 2026")).toBe("Received on 5 Dec 2026. The school's office will look at it.");
    expect(copy.view.status.accepted()).toBe("Admitted. The school has given your family a Rahat sign-in.");
    expect(copy.list.waiting("first", "sibling", 3)).toBe("On the first list: waiting list 3 for the seats for brothers and sisters.");
    expect(copy.list.offered("second", "general")).toBe("On the second list: offered a seat in the general seats.");
    expect(copy.list.ended.original_mismatch("Distance", false)).toBe(
      'The offer of a seat was withdrawn: the original paper for "Distance" didn\'t match the copy uploaded. That claim counts no points, and your child stays on the waiting list.',
    );
    expect(copy.points.refused(copy.reasons.address_mismatch!)).toBe("Not accepted: the address doesn't match the form");
    expect(copy.questions.window("24 Jan 2027", "3 Feb 2027")).toBe("You can ask between 24 Jan 2027 and 3 Feb 2027.");
  });
});
