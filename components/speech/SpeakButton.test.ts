// The Speak button's words while the microphone opens (Harsh's rule of
// 8 December 2026: a button is one or two words, and what it needs to explain
// goes in a line beside it). Read from the source, because vitest in this
// repository has no DOM (see components/app/SignOutButton.test.ts).

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { SPEAK_BUTTON_WORDS } from "./speak-words";

const strip = (src: string) => src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/\/\/[^\n]*/g, "");
const button = strip(readFileSync(new URL("./SpeakButton.tsx", import.meta.url), "utf8"));
const bar = strip(readFileSync(new URL("../app/AskRahat.tsx", import.meta.url), "utf8"));

describe("Speak while the microphone opens", () => {
  it("the button reads Opening…, and the line beside it says the microphone is opening and a press cancels", () => {
    expect(SPEAK_BUTTON_WORDS.starting).toBe("Opening…");
    expect(SPEAK_BUTTON_WORDS.startingLine).toBe("Opening the microphone… (press to cancel)");
  });

  it("shows that line, read out as it appears, only while the microphone opens", () => {
    expect(button).toMatch(/on \? W\.stop : starting \? W\.starting : label/);
    expect(button).toMatch(/\) : starting \? \(\s*<p role="status"[^>]*>\s*\{W\.startingLine\}/);
  });

  it("the Rahat bar's microphone line keeps the whole sentence", () => {
    expect(bar).toMatch(/state === "starting" \? SPEAK_BUTTON_WORDS\.startingLine/);
  });
});
