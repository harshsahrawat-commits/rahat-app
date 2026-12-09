// Keeps the journeys' screen names true to the product map (docs/user-journeys.md):
// each journey names the screens it walks with walks(), and every one must be a
// screen of docs/product-map/screens.json, so a screen that is renamed or taken
// away fails here, in Quality gates, before any browser runs. Each journey also
// names at least one screen, so the map can say which journeys pass through a
// screen.
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const HERE = __dirname;
const MAP = JSON.parse(readFileSync(path.join(HERE, "../docs/product-map/screens.json"), "utf8")) as { screens: { route: string }[] };
const SCREENS = new Set(MAP.screens.map((s) => s.route));

/** Each journey in a file: its title and the screens its walks() names. */
function journeysIn(file: string): { title: string; screens: string[] }[] {
  const text = readFileSync(path.join(HERE, file), "utf8");
  const starts = [...text.matchAll(/^test\("([^"]+)"/gm)];
  return starts.map((start, n) => {
    const body = text.slice(start.index, starts[n + 1]?.index ?? text.length);
    const screens = [...body.matchAll(/walks\(([^)]*)\)/g)].flatMap((call) => [...call[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]));
    return { title: start[1], screens };
  });
}

const FILES = readdirSync(HERE).filter((f) => f.endsWith(".journey.ts")).sort();

describe("every journey names the screens it walks by the product map's own names", () => {
  it("finds the journey files and their journeys", () => {
    expect(FILES.length).toBeGreaterThan(0);
    expect(FILES.flatMap(journeysIn).length).toBeGreaterThanOrEqual(14);
  });

  for (const file of FILES) {
    for (const journey of journeysIn(file)) {
      it(`${journey.title.split(":")[0]} (${file}) walks only screens that are on the product map`, () => {
        expect(journey.screens.length, "the journey names no screen with walks()").toBeGreaterThan(0);
        expect(journey.screens.filter((route) => !SCREENS.has(route))).toEqual([]);
      });
    }
  }
});
