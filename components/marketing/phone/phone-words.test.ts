// The website's phone design says exactly what its laptop design says (the owner, 22 October 2026): every
// piece of text a phone page shows is found, word for word, in the laptop design's files, so changing a
// sentence in one design and not the other fails here. Phone pages keep their text in {"…"} expressions
// (and the providers' names in Trust's list) so this can find it.
//
// Phones leave out the laptop's words about its drawings, because the phone design shows none (the owner,
// 25 October 2026, #369): the footer's note and Terms' "Illustrations." section.

import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const MARKETING = path.resolve(__dirname, "..");
const LAPTOP_FILES = ["HomeContent.tsx", "StatisticsSource.tsx", "MeetContent.tsx", "SchoolOutcomes.tsx", "outcomes.ts", "JourneyContent.tsx", "TrustContent.tsx", "PrivacyContent.tsx", "TermsContent.tsx", "MarketingSite.tsx", "website-pages.ts"];
const laptop = LAPTOP_FILES.map(file => readFileSync(path.join(MARKETING, file), "utf8")).join("\n");
const phoneFiles = readdirSync(__dirname).filter(file => file.endsWith(".tsx") && file !== "Icon.tsx");
const LAPTOP_ONLY = [
  "Illustrations do not show the product interface.",
  "Illustrations.",
  "The drawings explain the intended experience. They are illustrations, not screenshots of the product.",
];

function shownText(source: string): string[] {
  const inBraces = [...source.matchAll(/\{"((?:[^"\\]|\\.)*)"\}/g)].map(m => m[1]!);
  const providers = [...source.matchAll(/\["([^"]+)", "https:/g)].map(m => m[1]!);
  return [...inBraces, ...providers].filter(text => text.trim() !== "");
}

describe("the phone design's words", () => {
  it("finds text on every phone page", () => {
    for (const file of phoneFiles) expect(shownText(readFileSync(path.join(__dirname, file), "utf8")).length, file).toBeGreaterThan(0);
  });

  it("are the laptop design's words, word for word", () => {
    const missing = phoneFiles.flatMap(file => shownText(readFileSync(path.join(__dirname, file), "utf8"))
      .filter(text => !laptop.includes(text))
      .map(text => `${file}: ${text}`));
    expect(missing).toEqual([]);
  });

  it("leave out the laptop's words about its drawings, which phones do not show", () => {
    for (const text of LAPTOP_ONLY) expect(laptop, text).toContain(text);
    const shown = phoneFiles.flatMap(file => shownText(readFileSync(path.join(__dirname, file), "utf8")));
    expect(shown.filter(text => LAPTOP_ONLY.includes(text))).toEqual([]);
  });
});
