// Puts the React fix for #252 into Next.js's copies of React (patch-lib.mjs
// says what and why). Runs after every install and before every build.
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { clearOldCache, FILES, NEXT_VERSION, patchSource } from "./patch-lib.mjs";

const next = path.dirname(createRequire(import.meta.url).resolve("next/package.json"));

try {
  const { version } = JSON.parse(readFileSync(path.join(next, "package.json"), "utf8"));
  if (version !== NEXT_VERSION) {
    throw new Error(`React fix for #252: it was made for Next.js ${NEXT_VERSION} and ${version} is installed. Check whether this version still needs it (scripts/react-ping/patch-lib.mjs).`);
  }
  // Every file is checked before any is written, so a failure leaves none half done.
  const changes = FILES.map((name) => {
    const file = path.join(next, "dist/compiled", name);
    return { file, source: patchSource(readFileSync(file, "utf8"), name) };
  }).filter((change) => change.source !== null);
  for (const { file, source } of changes) writeFileSync(file, source);
  console.log(changes.length ? `React fix for #252: applied to ${changes.length} files.` : "React fix for #252: already in place.");
  if (process.argv.includes("--before-build") && clearOldCache(process.cwd())) {
    console.log("React fix for #252: dropped a build cache from before the fix.");
  }
} catch (error) {
  console.error(error.message);
  process.exit(1);
}
