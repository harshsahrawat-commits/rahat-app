// Checks the voice line brings its words into view when the card that was pressed is gone (#926).
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("the voice line that confirms an action whose card has gone", () => {
  const source = readFileSync(new URL("./voice.tsx", import.meta.url), "utf8");

  it("scrolls into view, only as far as needed, when its words change", () => {
    expect(source).toMatch(/useEffect\(\(\) => \{\s*if \(said\) line\.current\?\.scrollIntoView\?\.\(\{ block: "nearest" \}\);\s*\}, \[said\]\);/);
    expect(source).toMatch(/<div ref=\{line\} className=\{said \? `\$\{className\} scroll-mt-28` : undefined\}>/);
  });
});
