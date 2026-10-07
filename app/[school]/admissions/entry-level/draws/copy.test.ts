import { describe, expect, it } from "vitest";
import { termsFor } from "@/lib/terms";
import { drawsCopy } from "./copy";

/** Each phrase, the functions called with each shape of argument they take. */
const TRIES: unknown[][] = [[2, 1, "Thursday, 21 January 2027"], ["Thursday, 21 January 2027, 10:00 am", "the school hall"], [{ seatGroup: "sibling", kind: "tie", points: 70 }], ["Asha"]];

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

describe("the draws page's words (docs/admissions.md, step 19)", () => {
  it("use the school's own words for Class and Section", () => {
    const words = allStrings(drawsCopy(termsFor({ termForClass: "Grade", termForSection: "Division" })));
    expect(words.some((s) => /\bGrade\b/.test(s))).toBe(true);
    for (const s of words) expect(s, s).not.toMatch(/\b(Class|Classes|Section|Sections)\b/);
  });

  it("keep Rahat's calm voice and claim no AI", () => {
    for (const s of allStrings(drawsCopy(termsFor({ termForClass: "Class", termForSection: "Section" })))) expect(s, s).not.toMatch(/!|’|\bAI\b/);
  });

  it("name each draw by its seats, and the seats as an email says them", () => {
    const copy = drawsCopy(termsFor({ termForClass: "Class", termForSection: "Section" }));
    expect(copy.block({ seatGroup: "general", kind: "lottery", points: null })).toBe("General seats: the lottery");
    expect(copy.block({ seatGroup: "sibling", kind: "tie", points: 70 })).toBe("Seats for brothers and sisters: tied at 70 points");
    expect(copy.blockSeats({ seatGroup: "general", kind: "tie", points: 70 })).toBe("the general seats");
    expect(copy.blockSeats({ seatGroup: "staff_child", kind: "lottery", points: null })).toBe("the seats for children of the school's staff");
  });

  it("say how many families were emailed, and who to tell another way", () => {
    const { schedule, draw } = drawsCopy(termsFor({ termForClass: "Class", termForSection: "Section" }));
    expect(schedule.done(5, 0)).toBe("Scheduled. Emailed 5 families.");
    expect(schedule.done(1, 2)).toBe("Scheduled. Emailed 1 family; couldn't email 2 families, so tell them another way.");
    expect(draw.notice(3, 1, "7 Oct")).toBe("Notice emailed to 3 families on 7 Oct; couldn't email 1 family.");
    expect(schedule.done(0, 3)).toBe("Scheduled, but couldn't email the 3 families, so tell them another way.");
    expect(draw.notice(0, 1, "7 Oct")).toBe("The notice couldn't be emailed to the family on 7 Oct.");
  });
});
