import { describe, expect, it } from "vitest";
import { ON_RECORD_WORDS, showsChildConversations, showsDayConversations } from "./on-record";

/**
 * Conversations on a record's page (R6): when each part shows, and the words
 * it says. Which conversations a person reads is the database's, proven in
 * the tenant-isolation suite.
 */

describe("the child's page", () => {
  it("shows the part to whoever has a conversation about the child or may write about the child, and to nobody else", () => {
    expect(showsChildConversations(0, true)).toBe(true);
    expect(showsChildConversations(2, false)).toBe(true);
    expect(showsChildConversations(0, false)).toBe(false);
  });

  it("names the child by first name and says only the two sides see a conversation", () => {
    expect(ON_RECORD_WORDS.child.write("Aarav")).toBe("Write about Aarav");
    expect(ON_RECORD_WORDS.child.none("Aarav")).toBe("You have no conversations about Aarav yet.");
    expect(ON_RECORD_WORDS.child.intro("Aarav")).toMatch(/Only the two sides of each conversation see it\./);
  });
});

describe("the register day", () => {
  it("shows the part only when there is a conversation, so the register stays the page's work", () => {
    expect(showsDayConversations(0)).toBe(false);
    expect(showsDayConversations(1)).toBe(true);
  });

  it("names the Section and the day", () => {
    expect(ON_RECORD_WORDS.day.intro("4-A", "Monday, 9 November 2026")).toBe(
      "Your conversations about 4-A's register on Monday, 9 November 2026, or about one of its children that day.",
    );
  });
});

describe("the words never name Rahat's helper as an agent (decision 1)", () => {
  it("says no 'agent', 'assistant' or 'AI'", () => {
    const all = JSON.stringify(ON_RECORD_WORDS, (_k, v) => (typeof v === "function" ? v("Aarav", "Monday") : v));
    expect(all).not.toMatch(/\b(agent|assistant|AI)\b/i);
  });
});
