import { describe, expect, it } from "vitest";
import { checkFeedbackWords, feedbackRefusal, sentDay, sentFeedback } from "./rules";
import { FEEDBACK_MAX, FEEDBACK_WORDS } from "./words";

/**
 * What a screen checks before sending feedback, and the database's refusals
 * in words (send_feedback(), migration 20261130190000; the database's own
 * checks are proven in the RLS suite).
 */

describe("checkFeedbackWords", () => {
  it("keeps the words trimmed", () => {
    expect(checkFeedbackWords("  I'd like to take attendance every period.\n")).toEqual({ ok: true, words: "I'd like to take attendance every period." });
  });

  it("refuses nothing to send, and more than 4,000 characters", () => {
    expect(checkFeedbackWords("   ")).toEqual({ ok: false, error: FEEDBACK_WORDS.errors.empty });
    expect(checkFeedbackWords(undefined)).toEqual({ ok: false, error: FEEDBACK_WORDS.errors.empty });
    expect(checkFeedbackWords(42)).toEqual({ ok: false, error: FEEDBACK_WORDS.errors.empty });
    expect(checkFeedbackWords("x".repeat(FEEDBACK_MAX))).toEqual({ ok: true, words: "x".repeat(FEEDBACK_MAX) });
    expect(checkFeedbackWords("x".repeat(FEEDBACK_MAX + 1))).toEqual({ ok: false, error: FEEDBACK_WORDS.errors.tooLong });
  });
});

describe("feedbackRefusal", () => {
  it("says each refusal of send_feedback() in words, and anything else as try again", () => {
    expect(feedbackRefusal("feedback_empty")).toBe(FEEDBACK_WORDS.errors.empty);
    expect(feedbackRefusal("feedback_too_long")).toBe(FEEDBACK_WORDS.errors.tooLong);
    expect(feedbackRefusal("feedback_too_many")).toBe(FEEDBACK_WORDS.errors.tooMany);
    expect(feedbackRefusal("feedback_not_member")).toBe(FEEDBACK_WORDS.errors.notMember);
    expect(feedbackRefusal("feedback_side")).toBe(FEEDBACK_WORDS.errors.failed);
    expect(feedbackRefusal(undefined)).toBe(FEEDBACK_WORDS.errors.failed);
  });
});

describe("what the person reads back", () => {
  it("dates each piece by the day in India", () => {
    // 20:00 UTC on 27 November is 1:30 am on 28 November in India.
    expect(sentDay("2026-11-27T20:00:00Z")).toBe("28 November 2026");
    expect(sentDay("not a moment")).toBe("not a moment");
  });

  it("lists the newest first", () => {
    const rows = [
      { id: "b", words: "Older", sent_at: "2026-11-20T05:00:00Z" },
      { id: "a", words: "Newer", sent_at: "2026-11-28T05:00:00Z" },
    ];
    expect(sentFeedback(rows)).toEqual([
      { id: "a", words: "Newer", sentOn: "28 November 2026" },
      { id: "b", words: "Older", sentOn: "20 November 2026" },
    ]);
  });
});

describe("the words", () => {
  it("promise only what Rahat does: the team reads it, nobody at the school does, every two weeks", () => {
    expect(FEEDBACK_WORDS.intro).toContain("Only the Rahat team reads what you write");
    expect(FEEDBACK_WORDS.intro).toContain("every two weeks");
    // Hearing back about each piece comes with F3; until then no screen says it.
    for (const words of [FEEDBACK_WORDS.intro, FEEDBACK_WORDS.thanks]) expect(words).not.toMatch(/hear back/i);
  });
});
