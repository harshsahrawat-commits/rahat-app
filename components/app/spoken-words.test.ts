// Tests for how the Rahat bar tells a spoken question from a typed one (#1550).
import { describe, expect, it } from "vitest";
import { hearWords, keepHeard, spokenQuestion } from "./spoken-words";

describe("whether a question in the Rahat bar was spoken or typed", () => {
  it("counts a question sent again after a busy moment as spoken, as it was the first time", () => {
    let heard = hearWords(new Set(), "Mark Mohammad absent");
    expect(spokenQuestion(heard, "Mark Mohammad absent")).toBe(true);
    // The first send found Rahat busy; the words stay in the box and go again.
    heard = keepHeard(heard, ["Mark Mohammad absent", ""]);
    expect(spokenQuestion(heard, "Mark Mohammad absent")).toBe(true);
  });

  it("counts a question typed over the words heard as typed", () => {
    let heard = hearWords(new Set(), "Mark Mohammad absent");
    heard = keepHeard(heard, ["M", ""]);
    heard = keepHeard(heard, ["Mohammad absent today", ""]);
    expect(spokenQuestion(heard, "Mohammad absent today")).toBe(false);
  });

  it("counts a question as spoken when the person corrected a word heard by typing", () => {
    let heard = hearWords(new Set(), "Mark Mohammad absent");
    heard = keepHeard(heard, ["Mark Mohammed absent", ""]);
    expect(spokenQuestion(heard, "Mark Mohammed absent")).toBe(true);
  });

  it("forgets the words heard once the box is emptied, so the next question typed counts as typed", () => {
    let heard = hearWords(new Set(), "Mark Mohammad absent");
    heard = keepHeard(heard, ["", ""]);
    expect(spokenQuestion(heard, "Mark Mohammad absent")).toBe(false);
  });

  it("counts a question typed with no listening as typed", () => {
    expect(spokenQuestion(new Set(), "Mark Mohammad absent")).toBe(false);
  });
});
