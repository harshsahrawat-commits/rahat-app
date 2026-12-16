// The website's link arrows are Lucide's ArrowRight (LinkArrow.tsx), never the
// text arrow character (U+2192): Lexend has no arrow, so the browser drew that one glyph from
// the stand-in font, a different typeface from the words beside it (#318).

import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const DIRS = [path.join(process.cwd(), "components/marketing"), path.join(process.cwd(), "components/marketing/phone")];

describe("the website's link arrows", () => {
  it("draws every link arrow as the icon, never the text arrow Lexend lacks", () => {
    const withTextArrow = DIRS.flatMap((dir) =>
      readdirSync(dir)
        .filter((f) => f.endsWith(".tsx"))
        .filter((f) => readFileSync(path.join(dir, f), "utf8").includes("\u2192"))
        .map((f) => path.relative(process.cwd(), path.join(dir, f))),
    );
    expect(withTextArrow).toEqual([]);
  });
});
