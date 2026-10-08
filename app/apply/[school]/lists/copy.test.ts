import { describe, expect, it } from "vitest";
import { termsFor } from "@/lib/terms";
import { publicListsCopy } from "./copy";

/** Each phrase, the functions called with each shape of argument they take. */
const TRIES: unknown[][] = [["23 Jan 2027", 3], ["Nursery", "General seats: the lottery", "Saturday, 23 January 2027, 10:00 am", "the school hall"], ["lottery", "sibling", null], [{ kind: "waiting", place: 2 }], ["general"], [5, "points", 1]];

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

describe("the public lists' words (docs/admissions.md, step 17)", () => {
  it("use the school's own words for Class and Section", () => {
    const words = allStrings(publicListsCopy(termsFor({ termForClass: "Grade", termForSection: "Division" })));
    expect(words.some((s) => /\bGrade/.test(s))).toBe(true);
    for (const s of words) expect(s, s).not.toMatch(/\b(Class|Classes|Section|Sections)\b/);
  });

  it("keep Rahat's calm voice and claim no AI", () => {
    for (const s of allStrings(publicListsCopy(termsFor({ termForClass: "Class", termForSection: "Section" })))) expect(s, s).not.toMatch(/!|’|\bAI\b/);
  });

  it("say what is up and when, and where to ask", () => {
    const copy = publicListsCopy(termsFor({ termForClass: "Class", termForSection: "Section" }));
    expect(copy.stage.applicants.put("9 Jan 2027", 31)).toBe("Put up on 9 Jan 2027: 31 children.");
    expect(copy.stage.next.points("16 Jan 2027")).toBe("Every applicant's points go up on 16 Jan 2027.");
    expect(copy.stage.queries("24 Jan 2027", "3 Feb 2027")).toBe("Questions about the points: ask the school's office between 24 Jan 2027 and 3 Feb 2027.");
    expect(copy.stage.queries("24 Jan 2027", null)).toBe("Questions about the points: ask the school's office on 24 Jan 2027.");
    expect(copy.draws.line("Nursery", copy.draws.block("tie", "general", 70), "Saturday, 23 January 2027, 10:00 am", "the school hall")).toBe(
      "Nursery, General seats: tied at 70 points. Saturday, 23 January 2027, 10:00 am, at the school hall, with paper slips.",
    );
    expect(copy.draws.line("Nursery", copy.draws.block("lottery", "sibling", null), "Saturday, 23 January 2027, 10:00 am", "the school hall", true)).toBe(
      "Nursery, Seats for brothers and sisters: the lottery. Saturday, 23 January 2027, 10:00 am, at the school hall, on screen: the parents there make a number, and Rahat orders the children from it.",
    );
    expect(copy.held.matches("470291")).toBe("Checked in your browser: the number 470291 gives this order.");
    expect(copy.table.standing({ kind: "waiting", place: 2 })).toBe("Waiting list 2");
    expect(copy.plan.declared("Nursery", 12, 3)).toBe("Nursery has 12 seats. A quarter, 3, are filled by the Directorate of Education's own lottery.");
  });
});
