// Checks the voice line brings its words into view when the card that was pressed is gone (#926).
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("the voice line that confirms an action whose card has gone", () => {
  const source = readFileSync(new URL("./voice.tsx", import.meta.url), "utf8");

  it("scrolls into view, only as far as needed, when its words change", () => {
    expect(source).toMatch(/useEffect\(\(\) => \{\s*if \(said\) line\.current\?\.scrollIntoView\?\.\(\{ block: "nearest" \}\);\s*\}, \[said\]\);/);
    expect(source).toMatch(/className=\{said \? `\$\{className\} scroll-mt-28 outline-none` : "outline-none"\}>/);
  });

  // #861: the action whose row goes hands the keyboard to the line, which can take it.
  it("hands the keyboard to the line once the pressed button has gone", () => {
    expect(source).toMatch(/keepPlace\(\{\s+pressed,\s+line: \(\) => voice\.line\.current/);
    expect(source).toMatch(/const pressed = was\?\.matches\(":focus-visible"\) \? was : null;/);
    expect(source).toMatch(/<div ref=\{setLine\} tabIndex=\{-1\}/);
  });
});
