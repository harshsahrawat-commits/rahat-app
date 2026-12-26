// The React fix for #252 (patch-lib.mjs) is in every copy Next.js ships, and
// nothing can drop it quietly.
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import pkg from "../../package.json";
import { builtProblem, clearOldCache, FILES, NEXT_VERSION, patchSource } from "./patch-lib.mjs";

const COMPILED = path.join(process.cwd(), "node_modules/next/dist/compiled");
const read = (name: string) => readFileSync(path.join(COMPILED, name), "utf8");

/** Runs the installed pingSuspendedRoot for data that arrives while React is drawing the page that waits for it. */
function arrivesWhileDrawing(source: string): number {
  const found = source.match(/function pingSuspendedRoot\(root, wakeable, pingedLanes\) \{[\s\S]*?ensureRootIsScheduled\(root\);\s*\}/);
  const run = new Function(`
    const root = { pingCache: null, pingedLanes: 0, suspendedLanes: 0, warmLanes: 0 };
    let workInProgressRoot = root, workInProgressRootRenderLanes = 256, workInProgressRootExitStatus = 4,
      workInProgressRootPingedLanes = 0, workInProgressSuspendedRetryLanes = 0, executionContext = 2,
      globalMostRecentFallbackTime = 0;
    const now = () => 0, prepareFreshStack = () => {}, ensureRootIsScheduled = () => {};
    ${found![0]}
    pingSuspendedRoot(root, {}, 256);
    return workInProgressRootPingedLanes;
  `);
  return run() as number;
}

describe("the React fix for pages that never show (#252)", () => {
  it("React, as installed, remembers data that arrives while it is drawing the page", () => {
    expect(arrivesWhileDrawing(read("react-dom/cjs/react-dom-client.production.js"))).toBe(256);
    expect(arrivesWhileDrawing(read("react-dom-experimental/cjs/react-dom-client.production.js"))).toBe(256);
  });

  it("is in every installed copy: each already holds the fixed line", () => {
    for (const name of FILES) expect(patchSource(read(name), name), name).toBeNull();
  });

  it("leaves no copy out: every React file that draws pages is on the list", () => {
    const copies = readdirSync(COMPILED)
      .filter((folder) => folder.startsWith("react-dom"))
      .flatMap((folder) => readdirSync(path.join(COMPILED, folder, "cjs")).map((file) => `${folder}/cjs/${file}`))
      .filter((name) => read(name).includes("function pingSuspendedRoot("));
    expect(copies.sort()).toEqual([...FILES].sort());
  });

  it("stops with a plain message when the line is not there exactly once", () => {
    expect(() => patchSource("nothing like it", "x.js")).toThrow(/does not hold the expected line exactly once/);
    const faulty = "0 === (executionContext & 2) && prepareFreshStack(root, 0)";
    expect(() => patchSource(`${faulty};${faulty}`, "x.js")).toThrow(/exactly once/);
    expect(patchSource(faulty, "x.js")).toBe("0 === (executionContext & 2) ? prepareFreshStack(root, 0) : (workInProgressRootPingedLanes |= pingedLanes)");
  });

  it("is made for the one Next.js version installed, pinned exactly, on every install and before every build", () => {
    expect(pkg.dependencies.next).toBe(NEXT_VERSION);
    // The fixes for passed-on saves (#2003, scripts/passed-on-saves) and for
    // waiting saves (#2031, scripts/queued-saves) run after it on the same lines.
    expect(pkg.scripts.postinstall.split(" && ")[0]).toBe("node scripts/react-ping/patch.mjs");
    expect(pkg.scripts.prebuild.split(" && ")[0]).toBe("node scripts/react-ping/patch.mjs --before-build");
    expect(pkg.scripts.postbuild.split(" && ")[0]).toBe("node scripts/react-ping/check-build.mjs");
  });

  it("a build drops a cache from before the fix once, and keeps the one made after it", () => {
    const root = mkdtempSync(path.join(tmpdir(), "react-ping-"));
    const webpack = path.join(root, ".next/cache/webpack");
    mkdirSync(webpack, { recursive: true });
    expect(clearOldCache(root)).toBe(true);
    expect(existsSync(webpack)).toBe(false);
    mkdirSync(webpack, { recursive: true });
    expect(clearOldCache(root)).toBe(false);
    expect(existsSync(webpack)).toBe(true);
    rmSync(root, { recursive: true, force: true });
  });

  it("a build whose scripts lack the fix is stopped", () => {
    // The two shapes a build squeezes the fixed line into.
    expect(builtProblem(["a(0==(2&uM)?ip(e,0):uK|=t:uK|=t,x)"])).toBeNull();
    expect(builtProblem(["((4===uB||3===uB)&&0==(2&uM)?ip(e,0):uK|=t,x)"])).toBeNull();
    expect(builtProblem(["a(0==(2&uM)&&ip(e,0):uK|=t,x)"])).toMatch(/faulty line/);
    expect(builtProblem(["nothing"])).toMatch(/not found/);
  });
});
