// SOURCE SCAN, as app/sign-up/page.test.ts explains: vitest runs in node with no JSX renderer, so a page's output
// cannot be asserted here. Harsh, 5 December 2026 (audit F-254): Rahat never arranges the admin's screens by itself
// (no suggested Quick link, no Recent, no "Last opened", no remembered choice, no guess, no notice that it arranged
// something), so the admin always finds everything in the same place. Everyone else's screens still adapt. The rule
// itself is screensAdapt() in lib/habits/adapts.ts; what this guards is that every page asks it.

import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const APP = path.resolve(HERE, "..");
const stripComments = (src: string) => src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) return sources(full);
    return /\.tsx?$/.test(e.name) && !/\.test\.ts$/.test(e.name) ? [full] : [];
  });
}

/** What makes a screen change by itself from what the person did: each read, and each part that shows or keeps one. */
const ADAPTS = /\b(readRecent|readLastOpened|readChoice|readShowsHabitsNotice|sendChoice)\(|<(RecentList|RememberChoice|HabitsNotice|PutItBack)\b/;

/**
 * The reads a page makes for itself, where the page calls them (not where one is defined), the habits page's lists
 * among them. readShowsHabitsNotice and readQuickLinks are not: each takes the person's role and says no to the admin
 * itself (me/habits/read.test.ts, quick-links.test.ts), and a part drawn on the page shows only what a read gave it.
 */
const PAGE_READ = /(?<!function )\b(readRecent|readLastOpened|readChoice|readHabitsPage)\(/;
/** How close above a read its page must ask: the read's own statement, as the pages write them. */
const ASKED_WITHIN = 10;

describe("Mrs Rao's (admin) screens stay as they are (audit F-254)", () => {
  it("School set-up, which only the admin opens, never shows Recent, Last opened, a remembered choice or Rahat's notice", () => {
    const adaptive = sources(path.join(HERE, "admin")).filter((f) => ADAPTS.test(stripComments(readFileSync(f, "utf8"))));
    expect(adaptive.map((f) => path.relative(APP, f))).toEqual([]);
  });

  it("every other page asks whether the person's screens adapt just before each such read, so the admin's never do", () => {
    const unasked = sources(APP)
      .filter((f) => !f.startsWith(path.join(HERE, "admin") + path.sep))
      .flatMap((f) => {
        const src = stripComments(readFileSync(f, "utf8"));
        // A part drawn in the browser does only what its page hands it (the class chooser keeps a choice only when
        // its page passes it one to keep), so the page is the one that asks.
        if (/^\s*["']use client["']/.test(src)) return [];
        const lines = src.split("\n");
        return lines.flatMap((line, i) => {
          if (!PAGE_READ.test(line)) return [];
          const above = lines.slice(Math.max(0, i - ASKED_WITHIN), i + 1).join("\n");
          return /\badapts\b|\bscreensAdapt\(/.test(above) ? [] : [`${path.relative(APP, f)}:${i + 1}`];
        });
      });
    expect(unasked).toEqual([]);
  });
});
