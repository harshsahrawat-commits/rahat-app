#!/usr/bin/env node
// scripts/copy-files-to-drive.mjs
//
// A copy of every uploaded file on a hard drive the owner keeps
// (docs/second-copy-of-files-plan.md, "A copy on the owner's own drive").
// Run it with the drive plugged in:
//
//   npm run copy:files-to-drive -- /Volumes/<drive>/rahat-files
//
// It only adds: a file the drive already holds is left alone, nothing is ever
// deleted or overwritten, and it refuses a folder that does not exist (an
// unplugged drive). Settings come from the shell only: SUPABASE_URL (or
// NEXT_PUBLIC_SUPABASE_URL) and SUPABASE_SECRET_KEY. It prints counts and
// never a file name, an address or a key; its last line is the problem report.

import { createClient } from "@supabase/supabase-js";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { DriveRefusal, checkBucketsVisible, checkFolder, copyToDrive, problemReport } from "./copy-files-to-drive-lib.mjs";

async function main() {
  const folder = await checkFolder(process.argv[2]);
  const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) throw new DriveRefusal("SUPABASE_URL and SUPABASE_SECRET_KEY must be set in the shell.");
  // One non-secret fact about the source, so a shell still pointing at the local stack is seen at once.
  const local = /^https?:\/\/(127\.0\.0\.1|localhost)(:|\/|$)/.test(url);
  console.log(`reading the ${local ? "local stack (made-up files)" : "hosted project"}`);
  const supabase = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  await checkBucketsVisible(supabase);
  const counts = await copyToDrive({ supabase, folder });
  // Paths stay on the owner's own drive; the screen shows counts only.
  if (counts.shortPaths.length) await writeFile(join(folder, "short-files.txt"), `${counts.shortPaths.join("\n")}\n`);
  console.log(`copied ${counts.copied}, already there ${counts.alreadyThere}, erased meanwhile ${counts.vanished}, short on the drive ${counts.short}, failed ${counts.failed}, listings not read ${counts.listFailed}`);
  console.log(problemReport(counts));
  process.exitCode = counts.failed || counts.short || counts.listFailed ? 1 : 0;
}

main().catch((e) => {
  console.error(e instanceof DriveRefusal ? e.message : "The copy stopped before it finished.");
  console.log("Problem report: the copy did not run.");
  process.exitCode = 1;
});
