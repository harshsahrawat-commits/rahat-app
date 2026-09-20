// SOURCE SCAN (see app/sign-up/page.test.ts for why): no JSX renderer here.

import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const stripComments = (src: string) =>
  src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");
const code = stripComments(readFileSync(path.join(HERE, "not-found.tsx"), "utf8"));

describe("the root not-found page", () => {
  it("wears the product's look, not the marketing header and footer", () => {
    // The marketing header's links (#problem, #waitlist) only exist on the
    // home page; on a not-found page they go nowhere.
    expect(code).not.toMatch(/layout\/Header|layout\/Footer/);
    expect(code).not.toMatch(/#problem|#waitlist/);
    expect(code).toMatch(/<NotFoundHeader\b/);
    expect(code).toMatch(/<NotFoundView\b/);
  });

  it("uses a label that is also true for a parent, who has no classes", () => {
    expect(code).toMatch(/actionLabel="Go to your Rahat home"/);
  });

  it("supplies the main landmark the skip link points at", () => {
    expect(code).toMatch(/<main id="main">/);
  });

  it("keeps its tab title", () => {
    expect(code).toMatch(/title:\s*"Page not found — Rahat"/);
  });
});
