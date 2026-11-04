import { describe, expect, it } from "vitest";
import { chatGroups, GROUP_WORDS, startedWords } from "./chat-list";

// 4 November 2026, 10:30 am in India.
const NOW = new Date("2026-11-04T05:00:00Z");
const row = (id: string, lastMessageAt: string) => ({ id, title: id, schoolId: "s", lastMessageAt });

describe("chatGroups", () => {
  it("puts each chat under the India day of its last message, newest first, and leaves out an empty heading", () => {
    const groups = chatGroups(
      [
        row("monday", "2026-11-02T06:00:00Z"),
        // 1 am on 4 November in India, though still 3 November in UTC.
        row("early today", "2026-11-03T19:30:00Z"),
        row("today", "2026-11-04T04:00:00Z"),
        row("last month", "2026-10-20T06:00:00Z"),
        row("a week ago", "2026-10-28T06:00:00Z"),
      ],
      NOW,
    );
    expect(groups.map((g) => [g.label, g.chats.map((c) => c.id)])).toEqual([
      [GROUP_WORDS.today, ["today", "early today"]],
      [GROUP_WORDS.week, ["monday", "a week ago"]],
      [GROUP_WORDS.earlier, ["last month"]],
    ]);
  });

  it("calls the day before Yesterday", () => {
    expect(chatGroups([row("yesterday", "2026-11-03T12:00:00Z")], NOW)[0]?.label).toBe(GROUP_WORDS.yesterday);
  });
});

describe("startedWords", () => {
  it("says when a chat started, in India's time", () => {
    expect(startedWords("2026-11-04T02:42:00Z", NOW)).toBe("Started today at 8:12 am");
    expect(startedWords("2026-11-03T10:45:00Z", NOW)).toBe("Started yesterday at 4:15 pm");
    expect(startedWords("2026-11-02T03:35:00Z", NOW)).toBe("Started on Monday, 2 November at 9:05 am");
    expect(startedWords("not a time", NOW)).toBe("");
  });
});
