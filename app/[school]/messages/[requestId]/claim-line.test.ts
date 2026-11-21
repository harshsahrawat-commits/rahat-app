import { describe, expect, it } from "vitest";
import { MESSAGES_WORDS } from "@/lib/requests/messages";
import { claimLine } from "./claim-line";

const talk = MESSAGES_WORDS.conversation;

describe("claimLine", () => {
  it("says plainly that the person is handling it, for the department it went to", () => {
    expect(claimLine({ ok: true, claimedBy: "Omkar Office Test", mine: true }, "Finance")).toEqual({
      words: "You're handling this for Finance.",
      warn: false,
    });
    expect(claimLine({ ok: true, claimedBy: "Omkar Office Test", mine: true }, "the office")).toEqual({
      words: talk.handlingYou("the office"),
      warn: false,
    });
  });

  it("warns with the colleague's name when someone else is handling it, never saying taken", () => {
    const line = claimLine({ ok: true, claimedBy: "Omkar Office Test", mine: false }, "the office");
    expect(line).toEqual({ words: talk.handlingOther("Omkar Office Test"), warn: true });
    expect(line!.words).toMatch(/^Omkar Office Test is handling this\./);
    expect(line!.words).not.toMatch(/taken|take/i);
  });

  it("says nothing when nobody is handling it and it did not become theirs, as for a clerk opening her own family's question", () => {
    expect(claimLine({ ok: true, claimedBy: null, mine: false }, "the office")).toBeNull();
  });

  it("shows a refusal's words", () => {
    expect(claimLine({ ok: false, error: "Please try again." }, "the office")).toEqual({ words: "Please try again.", warn: true });
  });
});
