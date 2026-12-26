// Puts the fix for passed-on saves (#2003) into the installed Next.js
// (patch-lib.mjs says what and why). Runs after every install and before every
// build, right after the React fix, which checks the version of Next.js.
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { FILES, patchSource } from "./patch-lib.mjs";

const next = path.dirname(createRequire(import.meta.url).resolve("next/package.json"));

try {
  // Every file is checked before any is written, so a failure leaves none half done.
  const changes = FILES.map((name) => {
    const file = path.join(next, "dist", name);
    return { file, source: patchSource(readFileSync(file, "utf8"), name) };
  }).filter((change) => change.source !== null);
  for (const { file, source } of changes) writeFileSync(file, source);
  console.log(changes.length ? `Fix for passed-on saves (#2003): applied to ${changes.length} files.` : "Fix for passed-on saves (#2003): already in place.");
} catch (error) {
  console.error(error.message);
  process.exit(1);
}
