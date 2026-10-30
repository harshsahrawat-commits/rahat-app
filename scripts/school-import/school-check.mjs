#!/usr/bin/env node
// scripts/school-import/school-check.mjs
//
// Checks a package against the school import format
// (docs/school-import-format.md) without touching any database: counts each
// kind, and lists every record that breaks a rule, with its kind, line and id.
// Exit code 0 when the package is clean, 1 when it is not.
//
//   npm run school:check -- <folder>

import { pathToFileURL } from "node:url";
import { KINDS, PackageRefusal, checkPackage } from "./package.mjs";

/** @param {string} dir */
export async function report(dir) {
  const { manifest, problems, more, counts } = await checkPackage(dir, { keep: false });
  console.log(`${manifest.school.name} (/${manifest.school.slug}), from ${manifest.source}`);
  for (const kind of KINDS) {
    if (kind in counts) console.log(`  ${kind.padEnd(18)} ${counts[kind].toLocaleString("en-IN").padStart(12)}`);
  }
  if (problems.length === 0) {
    console.log("No problems.");
    return true;
  }
  console.log(`\n${problems.length + more} problem${problems.length + more === 1 ? "" : "s"}:`);
  for (const p of problems) console.log(`  ${p.kind} line ${p.line} (${p.key}): ${p.problem}`);
  if (more > 0) console.log(`  ... and ${more} more`);
  return false;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const dir = process.argv[2];
  if (!dir) {
    console.error("Usage: npm run school:check -- <folder>");
    process.exit(1);
  }
  report(dir)
    .then((clean) => process.exit(clean ? 0 : 1))
    .catch((e) => {
      console.error(e instanceof PackageRefusal ? e.message : e);
      process.exit(1);
    });
}
