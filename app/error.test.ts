// SOURCE SCAN (see app/sign-up/page.test.ts): vitest here has no DOM. The two
// "couldn't load" screens must catch what they are meant to, and their "Try
// again" must re-read from the server (issue #33).
import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const APP = path.dirname(fileURLToPath(import.meta.url));
const code = (file: string) =>
  readFileSync(path.join(APP, file), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");

describe("the 'couldn't reach Rahat' screens", () => {
  it("has one above the school's page frame, for /app and the frame itself", () => {
    // A boundary never catches its own segment's layout, so the school's
    // error screen cannot catch a failure in app/[school]/layout.tsx.
    expect(existsSync(path.join(APP, "error.tsx"))).toBe(true);
    expect(code("error.tsx")).toMatch(/Couldn't reach Rahat just now\./);
  });

  for (const file of ["error.tsx", "[school]/error.tsx", "[school]/admin/error.tsx"]) {
    it(`${file}: "Try again" re-reads from the server, not only resets`, () => {
      const src = code(file);
      expect(src).toMatch(/"use client"/);
      expect(src).toMatch(/startTransition\(\(\) => \{\s*router\.refresh\(\);\s*reset\(\);/);
      expect(src).toMatch(/heading\.current\?\.focus\(\)/);
    });
  }
});
