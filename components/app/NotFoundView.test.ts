// SOURCE SCAN (see app/sign-up/page.test.ts for why): no JSX renderer here.

import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const stripComments = (src: string) =>
  src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");
const code = stripComments(readFileSync(path.join(HERE, "NotFoundView.tsx"), "utf8"));

describe("NotFoundView", () => {
  it("says the page doesn't exist", () => {
    expect(code).toMatch(/This page doesn&rsquo;t exist\./);
  });

  it("offers one way on, and it is /app", () => {
    // /app sends staff to their school and a parent to /parent, so the same
    // button is right for whoever sees it.
    const hrefs = [...code.matchAll(/href="([^"]+)"/g)].map((m) => m[1]);
    expect(new Set(hrefs)).toEqual(new Set(["/app"]));
  });

  it("does not prefetch /app, which would cost a school lookup per view", () => {
    const links = code.match(/<Link\b/g) ?? [];
    const unprefetched = code.match(/prefetch=\{false\}/g) ?? [];
    expect(links.length).toBeGreaterThan(0);
    expect(unprefetched.length).toBe(links.length);
  });

  it("is a section for a page to place, not a page", () => {
    expect(code).not.toMatch(/<main\b/);
  });

  it("holds the voice rules: no exclamation marks, no emoji", () => {
    expect(code.match(/!(?![=.])/g) ?? []).toEqual([]);
    expect(code).not.toMatch(/\p{Extended_Pictographic}/u);
  });
});
