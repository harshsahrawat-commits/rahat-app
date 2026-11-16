// The product map shows Rahat as it is coded (docs/product-map.md). These
// checks fail the moment the map and the code part ways: a screen added or
// removed without the map, a link the code has that the map does not show,
// or a line the map quotes as its evidence that no longer says what it did.

import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { testLimit } from "@/lib/test-time";
import { extract, serialize } from "./extract.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const FACTS = path.join(ROOT, "docs/product-map/code-facts.json");
const WORDS = path.join(ROOT, "docs/product-map/screens.json");

type CodeLink = {
  kind: string;
  from: "screen" | "layout";
  at: string;
  pattern?: string;
  targets?: string[];
  computed?: string;
  external?: boolean;
};
type CodeScreen = { route: string; file: string; layouts: string[]; links: CodeLink[] };
type Evidence = { at: string; text?: string };
type Lead = { to: string | null; at?: string };
type Screen = {
  route: string;
  name: string;
  area: string;
  access: (Evidence & { people: string[]; result: string })[];
  actions: Evidence[];
  leadsTo: Lead[];
};
type Layout = { file: string; leadsTo: Lead[] };
type Words = { people: { id: string }[]; screens: Screen[]; layouts: Layout[] };

const facts: { screens: CodeScreen[] } = JSON.parse(readFileSync(FACTS, "utf8"));
const words: Words = JSON.parse(readFileSync(WORDS, "utf8"));
const routes = facts.screens.map((s) => s.route);

function lineAt(at: string): string | null {
  const m = /^(.+):(\d+)$/.exec(at);
  if (!m) return null;
  const file = path.join(ROOT, m[1]!);
  if (!existsSync(file)) return null;
  const lines = readFileSync(file, "utf8").split("\n");
  const n = Number(m[2]);
  return n >= 1 && n <= lines.length ? lines[n - 1]!.trim() : null;
}

describe("the code facts are the code's", () => {
  // Reading every screen's code takes about 4 seconds alone and more under the
  // full suite's load, past Vitest's default 5, so it gets its own limit
  // (scaled like every other, lib/test-time.ts).
  it("docs/product-map/code-facts.json is what scripts/product-map/extract.mjs reads from the code now", () => {
    expect(readFileSync(FACTS, "utf8"), "Run: node scripts/product-map/extract.mjs").toBe(serialize(extract()));
  }, testLimit(30_000));
});

describe("every screen in the code is on the map, and nothing else", () => {
  it("screens.json describes exactly the code's screens", () => {
    expect(words.screens.map((s) => s.route).sort()).toEqual([...routes].sort());
  });

  it("every screen says what it is, and who can open it, for every kind of person the map knows", () => {
    const people = words.people.map((p) => p.id).sort();
    for (const s of words.screens) {
      expect(s.name, s.route).toBeTruthy();
      expect(s.area, s.route).toBeTruthy();
      const covered = [...new Set(s.access.flatMap((a) => a.people))].sort();
      expect(covered, `${s.route}: who can open it`).toEqual(people);
    }
  });
});

describe("the map page can draw every screen", () => {
  // scripts/product-map/page/build.mjs gives each screen a short card name in
  // SHORT and refuses to build without one, so a new screen fails here, in
  // its own pull request, rather than when the page is next published.
  it("gives every screen of screens.json a short name on the map page, and no other", () => {
    const build = readFileSync(path.join(ROOT, "scripts/product-map/page/build.mjs"), "utf8");
    const block = /const SHORT = \{([\s\S]*?)\n\};/.exec(build)?.[1] ?? "";
    const named = [...block.matchAll(/^\s*"([^"]+)":/gm)].map((m) => m[1]);
    expect(named.sort()).toEqual(words.screens.map((s) => s.route).sort());
  });
});

describe("the map's evidence still says what it did", () => {
  it("every quoted line is still at its place, word for word", () => {
    for (const s of words.screens) {
      for (const a of s.access) {
        expect(lineAt(a.at), `${s.route} ${a.people.join(",")}: ${a.at}`).toBe(a.text?.trim());
      }
    }
  });

  it("every action and link the map shows points at a real line of code", () => {
    for (const s of words.screens) {
      for (const e of [...s.actions, ...s.leadsTo].filter((x) => x.at)) {
        expect(lineAt(e.at!), `${s.route}: ${e.at}`).not.toBeNull();
      }
    }
  });
});

describe("the map shows every way the code leads from screen to screen", () => {
  it("every place the map says a screen leads to is a screen of the code", () => {
    for (const s of [...words.screens, ...words.layouts]) {
      for (const lead of s.leadsTo) {
        // An outside site, an email address or a stored file is not a screen.
        if (lead.to === null || /^https?:/.test(lead.to)) continue;
        expect(routes, `${"route" in s ? s.route : s.file} leads to ${lead.to}`).toContain(lead.to);
      }
    }
  });

  it("every link written in a screen's own code is on the map", () => {
    for (const code of facts.screens) {
      const mine = words.screens.find((s) => s.route === code.route)!;
      for (const link of code.links.filter((l) => l.from === "screen" && !l.external)) {
        const shown = mine.leadsTo.some(
          (lead) => lead.at === link.at || (link.targets?.length === 1 && lead.to === link.targets[0]),
        );
        expect(shown, `${code.route}: ${link.pattern ?? link.computed} at ${link.at}`).toBe(true);
      }
    }
  });

  it("every link in a shared frame (header, side menu) is on the map once, under that frame", () => {
    const frameLinks = new Map<string, CodeLink>();
    for (const code of facts.screens) {
      for (const link of code.links.filter((l) => l.from === "layout" && !l.external)) frameLinks.set(link.at, link);
    }
    for (const [at, link] of frameLinks) {
      const file = at.split(":")[0]!;
      const frame = words.layouts.find((l) => l.file === file);
      const shown = frame?.leadsTo.some((lead) => lead.at === at || (link.targets?.length === 1 && lead.to === link.targets[0]));
      expect(shown, `${file}: ${link.pattern ?? link.computed} at ${at}`).toBe(true);
    }
  });
});
