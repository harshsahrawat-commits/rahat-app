import { describe, expect, it } from "vitest";
import { newTurn, staysOnPage, turnsFrom } from "./chat-turns";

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

  it("keeps the cards Rahat proposed under the answer they came with", () => {
    const card = {
      id: "card-1",
      runId: "run-1",
      tool: "add_to_diary",
      title: "Add to your diary",
      proposal: { words: "Call Aarav's mother", dueOn: "2026-11-06" },
      final: null,
      edited: false,
      cannotUndo: false,
      state: "waiting" as const,
      failed: null,
      expiresAt: "2026-11-11T04:30:00Z",
      change: null,
    };
    const turns = turnsFrom([
      { author: "person", body: "Remind me to call Aarav's mother on Friday", stopped: false },
      { author: "rahat", body: "Approve the card and it goes in your diary.", stopped: false, cards: [card] },
      { author: "person", body: "Thanks", stopped: false },
      { author: "rahat", body: "You're welcome.", stopped: false },
    ]);
    expect(turns.map((t) => t.cards)).toEqual([[card], []]);
  });

  it("keeps the buttons under the answer they came with", () => {
    const link = { href: "/parent/notices/n-1", title: "Open the notice: Trip forms" };
    const turns = turnsFrom([
      { author: "person", body: "Anything to do?", stopped: false },
      { author: "rahat", body: "The trip form needs your Done.", stopped: false, links: [link] },
      { author: "person", body: "Thanks", stopped: false },
      { author: "rahat", body: "You're welcome.", stopped: false },
    ]);
    expect(turns.map((t) => t.links)).toEqual([[link], []]);
    expect(newTurn("Hi").links).toEqual([]);
  });

  it("drops a message of Rahat's with no question before it", () => {
    expect(turnsFrom([{ author: "rahat", body: "Hello.", stopped: false }])).toEqual([]);
  });
});

describe("staysOnPage", () => {
  const AARAV = "https://app.userahat.com/parent/children/bbbbbbbb-0000-4000-8000-000000000001";

  it("is a button that only moves to a spot on the page it was asked on, so the bar closes", () => {
    expect(staysOnPage("/parent/children/bbbbbbbb-0000-4000-8000-000000000001#results", AARAV)).toBe(true);
    expect(staysOnPage("/parent/children/bbbbbbbb-0000-4000-8000-000000000001#register", `${AARAV}#results`)).toBe(true);
  });

  it("is not a button to another page, another child, another query or another site", () => {
    expect(staysOnPage("/parent/notices", AARAV)).toBe(false);
    expect(staysOnPage("/parent/children/bbbbbbbb-0000-4000-8000-000000000002#results", AARAV)).toBe(false);
    expect(staysOnPage("/parent/chats?chat=c1", "https://app.userahat.com/parent/chats")).toBe(false);
    expect(staysOnPage("https://example.com/parent/children/bbbbbbbb-0000-4000-8000-000000000001#results", AARAV)).toBe(false);
    expect(staysOnPage("/parent/notices", "not an address")).toBe(false);
  });
});
