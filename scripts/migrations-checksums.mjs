#!/usr/bin/env node
// scripts/migrations-checksums.mjs
//
// Regenerates (or verifies) supabase/migrations.checksums.json — the
// immutability manifest that pins each applied migration .sql to a sha256.
//
//   npm run migrations:checksums          # rewrite the manifest from disk
//   npm run migrations:checksums -- --check   # exit 1 if it would change (CI parity)
//
// WORKFLOW: you only ever run the rewrite mode after adding a NEW timestamped
// migration file. Never run it to "fix" a failing immutability test on an
// EXISTING file — that means you edited an applied migration, which you must
// instead revert and replace with a new migration. The committed diff makes
// any re-recording of an old hash obvious in review.

import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";

const MIGRATIONS_DIR = join(process.cwd(), "supabase", "migrations");
const MANIFEST = join(process.cwd(), "supabase", "migrations.checksums.json");

const COMMENT =
  "Immutability manifest for applied migrations. Never edit by hand. " +
  "Regenerate ONLY when adding a genuinely-new migration file: " +
  "`npm run migrations:checksums`. A changed hash on a previously-recorded " +
  "file means an applied migration was edited after the fact — fix by " +
  "reverting the edit and adding a new timestamped migration instead. " +
  "Enforced by supabase/migrations.test.ts.";

function buildManifest() {
  const files = readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith(".sql"))
    .sort();
  const migrations = {};
  for (const f of files) {
    const hash = createHash("sha256")
      .update(readFileSync(join(MIGRATIONS_DIR, f)))
      .digest("hex");
    migrations[f] = `sha256:${hash}`;
  }
  return { _comment: COMMENT, migrations };
}

function serialize(obj) {
  return JSON.stringify(obj, null, 2) + "\n";
}

const next = serialize(buildManifest());
const check = process.argv.includes("--check");

if (check) {
  let current = "";
  try {
    current = readFileSync(MANIFEST, "utf8");
  } catch {
    current = "";
  }
  if (current !== next) {
    console.error(
      "supabase/migrations.checksums.json is stale.\n" +
        "If you ADDED a new migration, run: npm run migrations:checksums\n" +
        "If a PREVIOUSLY-RECORDED file changed, you edited an applied " +
        "migration — revert it and add a new timestamped migration instead.",
    );
    process.exit(1);
  }
  console.log("migrations.checksums.json is up to date.");
  process.exit(0);
}

writeFileSync(MANIFEST, next);
console.log(
  `Wrote ${Object.keys(buildManifest().migrations).length} checksums to ${MANIFEST}`,
);
