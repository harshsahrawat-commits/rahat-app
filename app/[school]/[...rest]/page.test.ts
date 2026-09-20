import { describe, expect, it } from "vitest";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import UnknownPageInSchool, { metadata } from "./page";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const APP = path.resolve(HERE, "..", "..");

describe("app/[school]/[...rest] — a mistyped address inside a school", () => {
  it("raises not-found, so the school's own boundary shows it under the app header", () => {
    let thrown: unknown;
    try {
      UnknownPageInSchool();
    } catch (e) {
      thrown = e;
    }
    // Next's notFound() signal; the digest is what the framework matches on.
    expect((thrown as { digest?: string })?.digest).toMatch(/404/);
  });

  it("has a boundary to land on inside the school layout", () => {
    // Without app/[school]/not-found.tsx the throw would climb to the root
    // boundary and tear the app header away, which is the very thing this fixes.
    expect(existsSync(path.join(APP, "[school]", "not-found.tsx"))).toBe(true);
  });

  it("names the tab like the other not-found pages", () => {
    expect(metadata.title).toBe("Page not found — Rahat");
  });

  it("never stands without the API guard beside it", () => {
    // [school] matches any first segment, `api` included. The guard keeps an
    // unknown API address answering 404 instead of rendering this page.
    expect(existsSync(path.join(APP, "api", "[...rest]", "route.ts"))).toBe(true);
  });
});
