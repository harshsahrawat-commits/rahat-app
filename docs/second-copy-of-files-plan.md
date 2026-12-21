---
purpose: The plan for a second copy of every school's uploaded files, kept outside Supabase, with its cost and the two things the owner must choose
read_when: Building or changing the copy of uploaded files, or answering what happens to uploaded files if Supabase loses them
kind: plan
delete_when: The copy runs on hosted, a restore of a file from it has been tried, and "Backups and recovery" in docs/operations.md describes it as it is
verified: 2026-12-21 at 65f7378
---
# A second copy of uploaded files (checklist #135, from #42)

## The gap today

Supabase backs up the database every day, but not the files in Storage: a restore brings back each file's entry and not the file, so restored documents cannot be opened (`docs/operations.md`, "Backups and recovery"). Rahat keeps files in five private buckets (`BUCKETS` in `scripts/wipe-school-data-lib.mjs`): `documents`, `admission-documents`, `school-guides`, `workspace-files` and `board-circulars`. Production holds none yet, so nothing is at risk today. It must be running before the first real school's files go in.

## The design

- **Where the copy lives:** one private bucket at a second company, in a different account from Supabase. Recommended: Cloudflare R2, which is cheap and charges nothing to read files back out. Rahat already uses Cloudflare (Turnstile).
- **What copies it:** a new step of Rahat's hourly clock (`docs/operations.md`, "Rahat's clock"), so there is no new server and no new schedule. Each run lists each bucket in Supabase and in the copy, and copies up to a fixed number of files that the copy lacks, newest first. A file's path in the copy is `<bucket>/<same path>`. Rahat never changes a file after it is stored, so a name that is already in the copy is already right. The clock's row in `clock_runs` records counts only: files copied, files still waiting, failures. No file names, no school names.
- **Nothing to store in the database:** the two listings are compared each run, so this needs no migration and no database slot.
- **Read but never delete:** the keys Rahat holds for the copy may write new files and read them back, and cannot delete or overwrite. R2's bucket lock rule (a retention period on every object) backs this up, so even a leaked key cannot erase the copy. Supabase's own S3 keys are made for the clock only, as a pair kept in Vercel's Production settings next to the others (`.env.example` names them; nothing is printed or logged).
- **A file removed on purpose** (the 30-day erase of an unused working upload, `docs/operations.md`, "The documents bucket") stays in the copy until its retention ends, then the lock lets a person remove it. Wiping test data (`scripts/wipe-school-data.mjs`) is told to leave the copy alone, and its own runbook gains one line saying so.
- **Proof it works:** the admin-facing health line (`/api/health`) shows how many files wait for the copy, and the daily clock row fails loudly when the copy is more than one day behind. A restore drill copies one file back from the second copy and opens it, then is written into "Backups and recovery".

## Cost

| Item | Rate (Cloudflare, read 21 December 2026) | One school, ~20 GB of files |
|---|---|---|
| Storage | first 10 GB free, then US$0.0185 per GB-month | about US$0.19 a month |
| Copying in (writes) | 1 million a month free | free |
| Listing and checking | 10 million a month free | free |
| Reading back out | no charge | free |

Ten schools of 20 GB is about US$3.50 a month. The listing runs hourly, which is well inside the free allowances.

## What the owner must choose

1. **The company that holds the copy.** Recommended: Cloudflare R2 (above). The other two good choices are Backblaze B2 (about US$0.006 per GB-month, free reads up to three times the stored amount) and a second Amazon bucket in Mumbai (about US$0.025 per GB-month, in India). Only one choice changes anything Rahat does for a school: whether the copy is in India. Cloudflare lets the bucket be set to an Indian region only as a hint, not a promise.
2. **Who opens the account and makes the keys.** Opening an account and creating keys are things only the owner can do. The exact steps will be sent in one copy-pasteable message after the company is chosen.

## Build order

1. **Pull request 1:** the copy library and clock step, with the lock-friendly key handling, tests written first from the checks below, and the `.env.example` names. Off until the keys are set, like the memory lines step.
2. **Pull request 2:** the health line and the "more than a day behind" failure, the wipe's refusal to touch the copy, and the runbook ("Backups and recovery", "Rahat's clock").
3. **After the keys are set:** the restore drill on the local stack with a stand-in copy, then on hosted when the first school is set up (the owner's go, as for any production setting).

## Checks the build must pass

- A file in Supabase and not in the copy is copied on the next run, and a second run copies nothing.
- A run that has more waiting files than its limit copies the newest ones and reports how many still wait.
- A failed copy of one file is counted and does not stop the others.
- With no keys set the step does nothing and says so, and never fails the clock.
- The clock's row holds only counts, never a file name or a school.
- The copy is never asked to delete or overwrite anything.
- The wipe script does not touch the copy.
