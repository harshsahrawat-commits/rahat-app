import { describe, expect, it } from "vitest";
import { clockTime, LEARNED_WORDS, learnedLineWords } from "./learned-words";

// The fixed words of Part B on Mrs Sharma's page (teacher; Class teacher of
// 8-B). Harsh, 14 December 2026, answer 3b (a): Part B shows only how she
// works, never a line that counts lateness.

const names = { groups: new Map([["maths-8b", "Maths, 8-B"]]), sections: new Map([["8-b", "8-B"]]) };

/** Every word Part B can say, with every line it can make. */
function everyWord(): string {
  const lines = [
    learnedLineWords({ id: "1", kind: "usual_substitution", facts: { groupId: "maths-8b", times: 4, firstOn: "2026-10-02", latestOn: "2026-11-20" } }, names),
    learnedLineWords({ id: "2", kind: "register_time", facts: { sectionId: "8-b", minutes: 490, days: 11, firstOn: "2026-11-02", latestOn: "2026-11-13" } }, names),
    learnedLineWords({ id: "3", kind: "parent_replies", facts: { sameDay: 5, firstOn: "2026-11-02", latestOn: "2026-11-11" } }, names),
  ];
  return [...lines.flatMap((l) => (l ? [l.text, l.proof] : [])), LEARNED_WORDS.parentReplies, LEARNED_WORDS.deleteHint, LEARNED_WORDS.delete, LEARNED_WORDS.deleteWhat, LEARNED_WORDS.deleteNote, LEARNED_WORDS.deleteForGood, LEARNED_WORDS.deleting, LEARNED_WORDS.noneLeft, LEARNED_WORDS.deleteFailed].join("\n");
}

describe("the words of Part B on a staff member's page", () => {
  it("Mrs Sharma's lines read as how she works, each with its proof as counts and dates", () => {
    expect(learnedLineWords({ id: "1", kind: "usual_substitution", facts: { groupId: "maths-8b", times: 4, firstOn: "2026-10-02", latestOn: "2026-11-20" } }, names)).toEqual({
      text: "Usually the substitute for Maths, 8-B",
      proof: "From 4 substitutions, 2 October to 20 November.",
    });
    expect(learnedLineWords({ id: "2", kind: "register_time", facts: { sectionId: "8-b", minutes: 490, days: 11, firstOn: "2026-11-02", latestOn: "2026-11-13" } }, names)).toEqual({
      text: "Usually takes 8-B's attendance register around 8:10 am",
      proof: "From 11 days of that attendance register, 2 to 13 November.",
    });
    expect(learnedLineWords({ id: "3", kind: "parent_replies", facts: { sameDay: 5, firstOn: "2026-11-02", latestOn: "2026-11-11" } }, names)).toEqual({
      text: "Usually answers parents' messages the same day",
      proof: "From 5 parents' messages answered the same day, 2 to 11 November.",
    });
  });

  it("No Part B line ever counts lateness: none of its words says late, slow, delay, overdue, missed or behind", () => {
    expect(everyWord()).not.toMatch(/\b(late|later|lateness|slow|slowly|delay|delayed|overdue|missed|behind|took too long|not on time)\b/i);
  });

  it("A line whose group or Section can't be named, or whose facts are not whole, is not shown at all", () => {
    expect(learnedLineWords({ id: "1", kind: "usual_substitution", facts: { groupId: "gone", times: 4, firstOn: "2026-10-02", latestOn: "2026-11-20" } }, names)).toBeNull();
    expect(learnedLineWords({ id: "2", kind: "register_time", facts: { sectionId: "8-b", days: 11, firstOn: "2026-11-02", latestOn: "2026-11-13" } }, names)).toBeNull();
    expect(learnedLineWords({ id: "3", kind: "late_registers", facts: { firstOn: "2026-11-02", latestOn: "2026-11-13" } }, names)).toBeNull();
  });

  it("Times of day read as a clock: 8:10 am, 12:05 pm, 12:00 am", () => {
    expect([clockTime(490), clockTime(725), clockTime(0)]).toEqual(["8:10 am", "12:05 pm", "12:00 am"]);
  });
});
