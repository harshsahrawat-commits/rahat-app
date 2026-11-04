import { describe, expect, it } from "vitest";
import { newTurn, turnsFrom } from "./chat-turns";

describe("turnsFrom", () => {
  it("pairs each question with Rahat's answer after it, as the panel draws a chat read back", () => {
    const turns = turnsFrom([
      { author: "person", body: "Who in 3-A was absent more than twice in October?", stopped: false },
      { author: "rahat", body: "Three children: Aarav Mehta (4 days), Ishaan Verma (3) and Riya Kapoor (3).", stopped: false },
      { author: "person", body: "And in September?", stopped: false },
      { author: "rahat", body: "Only Aarav Mehta.", stopped: false },
    ]);
    expect(turns).toEqual([
      { ...newTurn("Who in 3-A was absent more than twice in October?"), text: "Three children: Aarav Mehta (4 days), Ishaan Verma (3) and Riya Kapoor (3)." },
      { ...newTurn("And in September?"), text: "Only Aarav Mehta." },
    ]);
  });

  it("keeps a question with no answer yet, and marks an answer cut off by leaving the page", () => {
    const turns = turnsFrom([
      { author: "person", body: "List 3-A's birthdays this month.", stopped: false },
      { author: "rahat", body: "Two so far:", stopped: true },
      { author: "person", body: "And 3-B?", stopped: false },
    ]);
    expect(turns.map((t) => [t.words, t.text, t.stopped])).toEqual([
      ["List 3-A's birthdays this month.", "Two so far:", true],
      ["And 3-B?", "", false],
    ]);
  });

  it("drops a message of Rahat's with no question before it", () => {
    expect(turnsFrom([{ author: "rahat", body: "Hello.", stopped: false }])).toEqual([]);
  });
});
