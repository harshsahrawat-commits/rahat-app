// Puts the fix for waiting saves (#2031) into the installed Next.js
// (patch-lib.mjs says what and why). Runs after every install and before every
// build, after the React fix, which checks the version of Next.js.
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { clearOldCache } from "../react-ping/patch-lib.mjs";
import { FILES, MARKER, patchSource } from "./patch-lib.mjs";

const next = path.dirname(createRequire(import.meta.url).resolve("next/package.json"));

try {
  // Every file is checked before any is written, so a failure leaves none half done.
  const changes = FILES.map((name) => {
    const file = path.join(next, "dist", name);
    return { file, source: patchSource(readFileSync(file, "utf8"), name) };
  }).filter((change) => change.source !== null);
  for (const { file, source } of changes) writeFileSync(file, source);
  console.log(changes.length ? `Fix for waiting saves (#2031): applied to ${changes.length} files.` : "Fix for waiting saves (#2031): already in place.");
  if (process.argv.includes("--before-build") && clearOldCache(process.cwd(), MARKER)) {
    console.log("Fix for waiting saves (#2031): dropped a build cache from before the fix.");
  }
} catch (error) {
  console.error(error.message);
  process.exit(1);
}
