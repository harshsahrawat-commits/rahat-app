import { describe, expect, it } from "vitest";
import { addToBox } from "./speak-box";

describe("words spoken into a box", () => {
  it("adds the words at the end, after a space, as typing on would", () => {
    expect(addToBox("", "Aarav reads well.", 2000)).toEqual({ text: "Aarav reads well.", added: true, full: false });
    expect(addToBox("Aarav reads well.", "He asks good questions.", 2000).text).toBe("Aarav reads well. He asks good questions.");
    // Spaces left at the end are tidied to one, and the service's own spacing too.
    expect(addToBox("Aarav reads well.   ", "  He   asks good questions. ", 2000).text).toBe("Aarav reads well. He asks good questions.");
  });

  it("carries straight on in a new line the teacher started", () => {
    expect(addToBox("Strengths: reading.\n", "To work on: spelling.", 2000).text).toBe("Strengths: reading.\nTo work on: spelling.");
    expect(addToBox("Strengths: reading.\n\n", "To work on", 2000).text).toBe("Strengths: reading.\n\nTo work on");
  });

  it("adds nothing for words that are only spaces", () => {
    expect(addToBox("Kind to others.", "   ", 2000)).toEqual({ text: "Kind to others.", added: false, full: false });
  });

  it("takes only the whole words that fit, and says the box is full", () => {
    // "Left the" (8) + " " + "last question" needs 22; 17 leaves room for " last" only.
    expect(addToBox("Left the", "last question", 17)).toEqual({ text: "Left the last", added: true, full: true });
    // Exactly at the edge: the word fits.
    expect(addToBox("Left the", "last", 13)).toEqual({ text: "Left the last", added: true, full: false });
    // No room for even the first word: nothing goes in.
    expect(addToBox("Left the", "questionnaire", 15)).toEqual({ text: "Left the", added: false, full: true });
    expect(addToBox("Full box", "more", 8)).toEqual({ text: "Full box", added: false, full: true });
    expect(addToBox("Full box", "", 8)).toEqual({ text: "Full box", added: false, full: true });
  });
});
