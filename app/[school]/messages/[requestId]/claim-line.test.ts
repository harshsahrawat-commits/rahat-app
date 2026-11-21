import { describe, expect, it } from "vitest";
import { MESSAGES_WORDS } from "@/lib/requests/messages";
import { claimLine } from "./claim-line";

const talk = MESSAGES_WORDS.conversation;

describe("claimLine", () => {
  it("says the person's own claim plainly", () => {
    expect(claimLine({ ok: true, claimedBy: "Omkar Office Test", mine: true })).toEqual({ words: talk.tookIt, warn: false });
  });

  it("warns with the colleague's name when someone else is handling it", () => {
    expect(claimLine({ ok: true, claimedBy: "Omkar Office Test", mine: false })).toEqual({
      words: talk.takenByOther("Omkar Office Test"),
      warn: true,
    });
  });

  it("says nothing when nobody is handling it and it did not become theirs, as for a clerk opening her own family's question", () => {
    expect(claimLine({ ok: true, claimedBy: null, mine: false })).toBeNull();
  });

  it("shows a refusal's words", () => {
    expect(claimLine({ ok: false, error: "Please try again." })).toEqual({ words: "Please try again.", warn: true });
  });
});
