// A save sent just after another page was pressed reaches the page that can
// keep it (#2003, patch-lib.mjs), in every copy of the line Next.js ships.
import { readFileSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { describe, expect, it } from "vitest";
import pkg from "../../package.json";
import { FILES, patchSource } from "./patch-lib.mjs";

const DIST = path.join(process.cwd(), "node_modules/next/dist");
const read = (name: string) => readFileSync(path.join(DIST, name), "utf8");

// The homework Save, as a build lists the places whose code holds it: API routes come first.
const CLOCK = "app/api/clock/tasks/route";
const MARK = "app/api/homework/[homeworkId]/not-done/route";
const HOMEWORK = "app/[school]/homework/page";
type Pick = (action: string, page: string, manifest: unknown) => string | undefined;
const manifest = (...places: string[]) => ({ node: { save: { workers: Object.fromEntries(places.map((p) => [p, {}])) } }, edge: {} });
const installed = createRequire(import.meta.url)("next/dist/server/app-render/action-utils.js") as { selectWorkerForForwarding: Pick };

/** The same choice in the squeezed file `next start` and Vercel run, with its helpers written out. */
function squeezed(name: string, page: string, places: string[]): string | undefined {
  const found = read(name).match(/if\(([\w$]+)&&!\1\[([\w$]+)\]\)\{return ([\w$]+)=(\(Object\.keys\(\1\)\.find\(.*?\)\[0\]\)|Object\.keys\(\1\)\[0\]),/);
  const [, workers, here, chosen, pick] = found!;
  const run = new Function(workers, here, `let ${chosen}; if (${workers} && !${workers}[${here}]) return ${chosen} = ${pick};`);
  return run(Object.fromEntries(places.map((p) => [p, {}])), page) as string | undefined;
}

describe("a save sent after another page was pressed (#2003)", () => {
  it("goes on to a page, never to an API route that merely shares some code with it", () => {
    expect(installed.selectWorkerForForwarding("save", "/[school]/calendar/page", manifest(MARK, HOMEWORK))).toBe("/[school]/homework");
    expect(installed.selectWorkerForForwarding("save", "/[school]/calendar/page", manifest(CLOCK, MARK, HOMEWORK))).toBe("/[school]/homework");
    for (const name of FILES.filter((f) => f.startsWith("compiled/"))) {
      expect(squeezed(name, "app/[school]/calendar/page", [CLOCK, MARK, HOMEWORK]), name).toBe(HOMEWORK);
    }
  });

  it("stays where it is when the page it was sent to holds it", () => {
    expect(installed.selectWorkerForForwarding("save", "/[school]/homework/page", manifest(MARK, HOMEWORK))).toBeUndefined();
    expect(squeezed("compiled/next-server/app-page.runtime.prod.js", HOMEWORK, [MARK, HOMEWORK])).toBeUndefined();
  });

  it("is fixed in every installed copy: each already holds the new line", () => {
    for (const name of FILES) expect(patchSource(read(name), name) === null, name).toBe(true);
  });

  it("leaves no copy out: every file of Next.js that passes a save on is on the list", () => {
    const copies = readdirSync(path.join(DIST, "compiled/next-server"))
      .filter((file) => file.endsWith(".js") && read(`compiled/next-server/${file}`).includes("x-action-forwarded"))
      .map((file) => `compiled/next-server/${file}`);
    expect(copies.sort()).toEqual(FILES.filter((f) => f.startsWith("compiled/")).sort());
  });

  it("stops with a plain message when the line is not there exactly once", () => {
    expect(() => patchSource("nothing like it", "x.js")).toThrow(/does not hold the expected line exactly once/);
    const faulty = "if(a&&!a[s]){return i=Object.keys(a)[0],(0,b)(i)}";
    expect(() => patchSource(`${faulty}${faulty}`, "x.js")).toThrow(/exactly once/);
    const fixed = patchSource(faulty, "x.js");
    expect(fixed).toBe('if(a&&!a[s]){return i=(Object.keys(a).find((name) => !name.endsWith("/route")) || Object.keys(a)[0]),(0,b)(i)}');
    expect(patchSource(fixed!, "x.js")).toBeNull();
  });

  it("is made on every install and before every build", () => {
    expect(pkg.scripts.postinstall.split(" && ")).toContain("node scripts/passed-on-saves/patch.mjs");
    expect(pkg.scripts.prebuild.split(" && ")).toContain("node scripts/passed-on-saves/patch.mjs");
  });
});
