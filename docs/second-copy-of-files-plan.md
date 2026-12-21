---
purpose: The plan for a second copy of every school's uploaded files, kept outside Supabase, with its cost and the four things the owner must choose
read_when: Building or changing the copy of uploaded files, or answering what happens to uploaded files if Supabase loses them
kind: plan
delete_when: The copy runs on hosted, a restore of a file from it has been tried, and "Backups and recovery" in docs/operations.md describes it as it is
verified: 2026-12-21 at c05f76b
---
# A second copy of uploaded files (checklist #135, from #42)

## The gap today

Supabase backs up the database every day, but not the files in Storage: a restore brings back each file's entry and not the file, so restored documents cannot be opened (`docs/operations.md`, "Backups and recovery"). Rahat keeps files in five private buckets (`BUCKETS` in `scripts/wipe-school-data-lib.mjs`): `documents`, `admission-documents`, `school-guides`, `workspace-files` and `board-circulars`. Production holds none yet, so nothing is at risk today. It must be running before the first real school's files go in.

## The design

- **Where the copy lives:** one private bucket at a second company, in a different account from Supabase. Recommended: Cloudflare R2, which is cheap and charges nothing to read files back out. Rahat already uses Cloudflare (Turnstile).
- **What copies it:** a new step of Rahat's hourly clock (`docs/operations.md`, "Rahat's clock"), so there is no new server and no new schedule. Each run lists each bucket in Supabase and in the copy, and copies up to a fixed number of files that the copy lacks, newest first. A file's path in the copy is `<bucket>/<same path>`. Rahat never changes a file after it is stored, so a name that is already in the copy is already right. The clock's row in `clock_runs` records counts only: files copied, files still waiting, failures. No file names, no school names.
- **Nothing to store in the database:** the two listings are compared each run, so this needs no migration and no database slot.
- **Hard to delete:** R2 has no key that writes but cannot delete, so the protection is the bucket's lock rule: every object is kept for a retention period (proposed: 60 days, the owner's choice) in which nobody, a leaked key included, can delete or overwrite it. After that period a leaked key could remove older files, so the keys sit only in Vercel's Production settings, next to the others (`.env.example` names them; nothing is printed or logged), and Rahat's code only ever lists, reads and writes new names. Supabase's own S3 keys are made for the clock only.
- **A file removed on purpose** (the 30-day erase of an unused working upload, `docs/operations.md`, "The workspace files bucket" and "Rahat's clock") stays in the copy: Rahat never removes anything from the copy, so an erased upload is kept there until someone removes it by hand after its lock ends (owner's choice 3 below). The copy step must not fail when bytes have gone from Supabase between listing and reading. Wiping test data (`scripts/wipe-school-data.mjs`) is told to leave the copy alone, and its own runbook gains one line saying so.
- **Proof it works:** the clock's row in `clock_runs` records how many files wait for the copy, and a run fails loudly when the copy is more than one day behind. `/api/health` stays as it is: it is public and answers only which half failed. A restore drill copies one file back from the second copy and opens it, then is written into "Backups and recovery".

## Cost

| Item | Rate (Cloudflare, read 21 December 2026) | One school, ~20 GB of files |
|---|---|---|
| Storage | first 10 GB free, then US$0.0185 per GB-month | about US$0.19 a month |
| Copying in and listing (Class A) | 1 million a month free, shared | free; hourly listing of five buckets uses well under 1 percent |
| Checking and reading back (Class B) | 10 million a month free | free |
| Reading back out | no charge | free |

Ten schools of 20 GB is about US$3.50 a month. The listing runs hourly, which is well inside the free allowances.

## What the owner must choose

1. **The company that holds the copy.** Recommended: Cloudflare R2 (above). The other two good choices are Backblaze B2 (about US$0.006 per GB-month, free reads up to three times the stored amount) and a second Amazon bucket in Mumbai (about US$0.025 per GB-month, in India). Only one choice changes anything Rahat does for a school: whether the copy is in India. Cloudflare R2 has no Indian region (only an Asia-Pacific hint, best effort), so keeping the copy in India means the Mumbai Amazon bucket.
2. **How long a copied file is locked.** Proposed 60 days; longer is safer against a leak, costs nothing extra, and only delays removing erased files by hand.
3. **Do files Rahat erased on purpose stay in the copy?** Recommended: yes, they stay. The copy exists to be safe, an erased upload is one nothing refers to any more, and a bucket expiry rule would work by age and also delete copies of files still in use. The other way is a later step that removes the copy of a file whose entry says it was erased, once the lock lapses; that makes Rahat able to delete in the copy, so it is not built unless asked.
4. **Who opens the account and makes the keys.** Opening an account and creating keys are things only the owner can do. The exact steps will be sent in one copy-pasteable message after the company is chosen.

## Build order

1. **Pull request 1:** the copy library and clock step, tests written first from the checks below, and the `.env.example` names. Off until the keys are set, like the memory lines step.
2. **Pull request 2:** the "more than a day behind" failure and the waiting count in the clock's row, and the runbook, with one line that the wipe never touches the copy ("Backups and recovery", "Rahat's clock").
3. **After the keys are set:** the restore drill on the local stack with a stand-in copy, then on hosted when the first school is set up (the owner's go, as for any production setting).

## Checks the build must pass

- A file in Supabase and not in the copy is copied on the next run, and a second run copies nothing.
- A run that has more waiting files than its limit copies the newest ones and reports how many still wait.
- A failed copy of one file is counted and does not stop the others.
- With no keys set the step does nothing and says so, and never fails the clock.
- The clock's row holds only counts, never a file name or a school.
- The copy is never asked to delete or overwrite anything.
- A file erased at Supabase after it was copied stays in the copy, and a file erased before it was copied is counted as vanished, not as a failure.
- The wipe script does not touch the copy.
