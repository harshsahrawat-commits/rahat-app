// A save sent while pages are still on their way leaves the browser (#2031,
// patch-lib.mjs), whatever was pressed before it. The scenes run Next.js's own
// line of pages and saves, as installed; only what each one does is a stand-in.
import { readFileSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import pkg from "../../package.json";
import { builtProblem, FILES, patchSource } from "./patch-lib.mjs";

const DIST = path.join(process.cwd(), "node_modules/next/dist");
const read = (name: string) => readFileSync(path.join(DIST, name), "utf8");

type Step = { type: "navigate" | "restore" | "server-action" | "refresh"; name?: string };
type Line = { action: (state: string, step: Step) => unknown; dispatch: (step: Step, show: () => void) => void };
type Queue = { createMutableActionQueue: (state: string, hooks: null) => Line };

/** The installed file as Node reads it. It names packages that only a build provides, and the scenes need none of them. */
function installed(): Queue {
  const real = createRequire(path.join(DIST, FILES[0]!));
  const needed = ["react", "./router-reducer/router-reducer-types", "../../shared/lib/is-thenable"];
  const held = { exports: {} as Queue };
  const run = new Function("require", "module", "exports", read(FILES[0]!));
  run((name: string) => (needed.includes(name) ? real(name) : {}), held, held.exports);
  return held.exports;
}

const page = (name: string): Step => ({ type: "navigate", name });
const save = (name: string): Step => ({ type: "server-action", name });
const back: Step = { type: "restore", name: "Back" };

/** What reaches Rahat when a person does these things one after the other, each before the one before it is done. */
async function reaches(...steps: Step[]): Promise<string[]> {
  vi.useFakeTimers();
  const line = installed().createMutableActionQueue("", null);
  vi.stubGlobal("window", { location: { origin: "https://app.example" } });
  const reached: string[] = [];
  line.action = (state, step) => {
    if (step.type === "server-action") reached.push(step.name!);
    if (step.type === "restore") return state;
    return new Promise((done) => setTimeout(done, 1000, state));
  };
  for (const step of steps) {
    line.dispatch(step, () => {});
    await vi.advanceTimersByTimeAsync(100);
  }
  await vi.advanceTimersByTimeAsync(20_000);
  return reached;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("a save sent while pages are still on their way (#2031)", () => {
  it("reaches Rahat after two pages were pressed one after the other", async () => {
    expect(await reaches(page("Calendar"), page("Attendance"), save("the homework's words"))).toEqual(["the homework's words"]);
  });

  it("reaches Rahat when a page was pressed between it and an earlier save", async () => {
    expect(await reaches(save("first"), page("Calendar"), save("second"))).toEqual(["first", "second"]);
  });

  it("reaches Rahat once, and in its order, in the orders that always worked", async () => {
    expect(await reaches(page("Calendar"), save("only"))).toEqual(["only"]);
    expect(await reaches(save("first"), save("second"), page("Calendar"), save("third"))).toEqual(["first", "second", "third"]);
    expect(await reaches(page("Calendar"), back, save("only"))).toEqual(["only"]);
  });

  it("is fixed in every installed copy: each already holds the new lines", () => {
    for (const name of FILES) expect(patchSource(read(name), name) === null, name).toBe(true);
  });

  it("leaves no copy out: every file of Next.js that keeps the line in a browser is on the list", () => {
    const copies = ["client", "esm/client"].flatMap((folder) =>
      readdirSync(path.join(DIST, folder), { recursive: true, encoding: "utf8" })
        .map((file) => `${folder}/${file}`)
        .filter((name) => name.endsWith(".js") && read(name).includes("actionQueue.pending.next")));
    expect(copies.sort()).toEqual([...FILES].sort());
  });

  it("stops with a plain message when the line is not there exactly once", () => {
    const line = "        newAction.next = actionQueue.pending.next;";
    expect(() => patchSource("nothing like it", "x.js")).toThrow(/does not hold the expected line exactly once/);
    expect(() => patchSource(`${line}\n${line}`, "x.js")).toThrow(/exactly once/);
    const fixed = patchSource(line, "x.js");
    expect(fixed).toBe(`${line}\n        if (actionQueue.last === actionQueue.pending) {\n            actionQueue.last = newAction;\n        }`);
    expect(patchSource(fixed!, "x.js")).toBeNull();
  });

  it("is made on every install and before every build, and a build without it is stopped", () => {
    expect(pkg.scripts.postinstall.split(" && ")).toContain("node scripts/queued-saves/patch.mjs");
    expect(pkg.scripts.prebuild.split(" && ")).toContain("node scripts/queued-saves/patch.mjs --before-build");
    expect(pkg.scripts.postbuild.split(" && ")).toContain("node scripts/queued-saves/check-build.mjs");
    // The place as a build squeezes it, without the fix and with it.
    expect(builtProblem(["(e.pending.discarded=!0,l.next=e.pending.next,e.pending.payload.type===n.A&&(e.needsRefresh=!0))"])).toMatch(/faulty line/);
    expect(builtProblem(["(e.pending.discarded=!0,l.next=e.pending.next,e.last===e.pending&&(e.last=l),e.pending.payload.type===n.A)"])).toBeNull();
    expect(builtProblem(["nothing"])).toMatch(/not found/);
  });
});
