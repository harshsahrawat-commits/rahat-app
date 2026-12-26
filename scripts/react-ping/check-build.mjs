// Stops a build whose browser scripts lack the React fix for #252
// (patch-lib.mjs), as a build cache from before the fix could leave them.
import { readFileSync, rmSync } from "node:fs";
import path from "node:path";
import { builtProblem } from "./patch-lib.mjs";

// The scripts every page of Rahat loads first; React is among them. (The
// "framework" script is for Next.js's older kind of page, which Rahat has
// none of, and carries a different React.)
const { rootMainFiles } = JSON.parse(readFileSync(path.join(process.cwd(), ".next/build-manifest.json"), "utf8"));
const scripts = rootMainFiles.map((name) => readFileSync(path.join(process.cwd(), ".next", name), "utf8"));
const problem = builtProblem(scripts);
if (problem) {
  // The next build then starts from nothing, so a stale cache cannot fail it twice.
  for (const stale of [".next/cache/webpack", ".next/cache/react-fix-252"]) rmSync(path.join(process.cwd(), stale), { recursive: true, force: true });
  console.error(problem);
  process.exit(1);
}
console.log("React fix for #252: present in the built scripts.");
