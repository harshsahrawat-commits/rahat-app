import { describe, expect, it } from "vitest";
import { termsFor } from "@/lib/terms";
import { listsCopy } from "./copy";

/** Each phrase, the functions called with each shape of argument they take. */
const TRIES: unknown[][] = [[3, "points", 2], [["Tara", "Tarun"]], ["Seats for brothers and sisters", "Asha"], [{ kind: "tie_waiting", points: 50, from: 3, to: 4 }]];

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

describe("the lists page's words (docs/admissions.md, step 16)", () => {
  it("use the school's own words for Class and Section", () => {
    const words = allStrings(listsCopy(termsFor({ termForClass: "Grade", termForSection: "Division" })));
    expect(words.some((s) => /\bGrade\b/.test(s))).toBe(true);
    for (const s of words) expect(s, s).not.toMatch(/\b(Class|Classes|Section|Sections)\b/);
  });

  it("keep Rahat's calm voice and claim no AI", () => {
    for (const s of allStrings(listsCopy(termsFor({ termForClass: "Class", termForSection: "Section" })))) expect(s, s).not.toMatch(/!|’|\bAI\b/);
  });

  it("say what each place on a list means", () => {
    const { standing } = listsCopy(termsFor({ termForClass: "Class", termForSection: "Section" })).table;
    expect(standing({ kind: "offered", place: 3 })).toBe("Offered a seat");
    expect(standing({ kind: "waiting", place: 2 })).toBe("Waiting list 2");
    expect(standing({ kind: "lottery", seats: 4 })).toBe("In the draw");
    expect(standing({ kind: "tie_for_seats", points: 70, seats: 1 })).toBe("Tied at 70 for the last seat: the draw decides, and the rest wait first");
    expect(standing({ kind: "tie_for_seats", points: 70, seats: 2 })).toBe("Tied at 70 for the last 2 seats: the draw decides, and the rest wait first");
    expect(standing({ kind: "tie_waiting", points: 50, from: 3, to: 4 })).toBe("Tied at 50: waiting list 3 to 4, by the draw");
  });

  it("say how a group's seats are filled", () => {
    const copy = listsCopy(termsFor({ termForClass: "Class", termForSection: "Section" }));
    expect(copy.groupLine(20, "points", 2)).toBe("20 seats, by points, 2 of them left empty by other groups.");
    expect(copy.groupChildren(31, "lottery", 22)).toBe("31 children for 22 seats: the draw decides who is offered a seat and the waiting list's order.");
    expect(copy.groupChildren(3, "lottery", 22)).toBe("3 children: every one is offered a seat.");
    expect(copy.groupChildren(31, "lottery", 22, true)).toBe("31 children for 22 seats: the draw decided who is offered a seat and the waiting list's order.");
    expect(copy.goingUp.sent(5, 0, "23 Jan, 10:00 am")).toBe("Each family was emailed its child's place on 23 Jan, 10:00 am: 5 families.");
    expect(copy.goingUp.sent(0, 3, "23 Jan, 10:00 am")).toBe(
      "The email with each child's place couldn't reach the families on 23 Jan, 10:00 am (3 families), so tell them another way.",
    );
    expect(copy.goingUp.sent(4, 1, "23 Jan, 10:00 am")).toBe(
      "Each family was emailed its child's place on 23 Jan, 10:00 am: 4 families; 1 family couldn't be reached, so tell them another way.",
    );
    expect(copy.goingUp.waiting("23 Jan 2027")).toBe(
      "It goes up on the school's public admissions page on 23 Jan 2027. That day, each family is emailed its child's place: come back here to send it.",
    );
    expect(copy.state.drawPending(2, 7)).toBe("This list needs 2 draws of lots for 7 children before it can be published. Schedule and record them in Draws of lots.");
  });
});
