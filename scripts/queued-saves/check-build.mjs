// Stops a build whose browser scripts lack the fix for waiting saves (#2031,
// patch-lib.mjs), as a build cache from before the fix could leave them.
import { readFileSync, rmSync } from "node:fs";
import path from "node:path";
import { builtProblem, MARKER } from "./patch-lib.mjs";

// The scripts every page of Rahat loads first; the line of saves is among them.
const { rootMainFiles } = JSON.parse(readFileSync(path.join(process.cwd(), ".next/build-manifest.json"), "utf8"));
const problem = builtProblem(rootMainFiles.map((name) => readFileSync(path.join(process.cwd(), ".next", name), "utf8")));
if (problem) {
  // The next build then starts from nothing, so a stale cache cannot fail it twice.
  for (const stale of [".next/cache/webpack", `.next/cache/${MARKER}`]) rmSync(path.join(process.cwd(), stale), { recursive: true, force: true });
  console.error(problem);
  process.exit(1);
}
console.log("Fix for waiting saves (#2031): present in the built scripts.");
