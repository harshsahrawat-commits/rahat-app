import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ADMIN_COPY, SET_UP_AREAS, findArea } from "./copy";

const HERE = path.dirname(fileURLToPath(import.meta.url));

/** Every string the admin area shows. */
function allCopy(): string[] {
  const out: string[] = [];
  const walk = (v: unknown) => {
    if (typeof v === "string") out.push(v);
    else if (v && typeof v === "object") Object.values(v).forEach(walk);
  };
  walk(ADMIN_COPY);
  SET_UP_AREAS.forEach((a) => out.push(a.title, a.summary));
  return out;
}

describe("the admin area's words", () => {
  it("keeps Rahat's calm voice: no exclamation marks, no emoji, plain apostrophes", () => {
    for (const s of allCopy()) {
      expect(s, s).not.toMatch(/!/);
      expect(s, s).not.toMatch(/\p{Extended_Pictographic}/u);
      expect(s, s).not.toMatch(/&rsquo;|&apos;|’/);
    }
  });

  it("never shows an internal name or the hidden primary/secondary split", () => {
    for (const s of allCopy()) {
      expect(s, s).not.toMatch(/\b(division|primary|secondary|class_levels|enrollments?|staff\.role|admin_)\b/i);
    }
  });

  it("writes Class and Section with capitals, as the school's own terms", () => {
    for (const s of allCopy()) {
      expect(s, s).not.toMatch(/\bsections?\b/);
      // Lowercase "class" only inside "co-class teacher", the doc's own word.
      expect(s, s).not.toMatch(/(?<!co-)\bclass(es)?\b/);
    }
  });

  it("builds its step labels and tab titles from the same place", () => {
    expect(ADMIN_COPY.overview.stepLabel(3)).toBe("Step 3");
    expect(ADMIN_COPY.titles.forArea("Staff")).toBe("Staff — School set-up — Rahat");
    expect(ADMIN_COPY.titles.notFound).toBe("Page not found — Rahat");
  });

  it("makes no claim about AI", () => {
    for (const s of allCopy()) expect(s, s).not.toMatch(/\bA\.?I\.?\b/);
  });
});

describe("the set-up areas", () => {
  it("has the six areas of the plan, in order", () => {
    expect(SET_UP_AREAS.map((a) => a.title)).toEqual([
      "Session and terms",
      "Classes and Sections",
      "Subjects",
      "Staff",
      "Who teaches what",
      "Settings",
    ]);
  });

  it("gives each a unique, lowercase address and a one-line summary", () => {
    const slugs = SET_UP_AREAS.map((a) => a.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
    for (const a of SET_UP_AREAS) {
      expect(a.slug).toMatch(/^[a-z]+$/);
      expect(a.summary.length).toBeGreaterThan(20);
    }
  });

  it("finds an area by its address, and nothing else", () => {
    expect(findArea("staff")?.title).toBe("Staff");
    expect(findArea("nope")).toBeNull();
    expect(findArea("")).toBeNull();
  });

  it("guards the layout and every page, because Next builds a page the layout does not render", () => {
    const files = ["layout.tsx", "page.tsx", path.join("[area]", "page.tsx")];
    for (const f of files) {
      const src = readFileSync(path.join(HERE, f), "utf8");
      expect(src, f).toMatch(/await requireAdminSchool\(school\)/);
    }
    // Every page anywhere under admin/ must guard too, including the folders
    // later steps add beside [area].
    const pages: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const full = path.join(dir, name);
        if (statSync(full).isDirectory()) walk(full);
        else if (name === "page.tsx") pages.push(full);
      }
    };
    walk(HERE);
    expect(pages.length).toBeGreaterThanOrEqual(2);
    for (const page of pages) {
      expect(readFileSync(page, "utf8"), page).toMatch(/await requireAdminSchool\(/);
    }
  });
});
