---
purpose: The plan for a second copy of every school's uploaded files, at Amazon in Hyderabad, with its cost, the owner's choices and the account steps
read_when: Building or changing the copy of uploaded files, or answering what happens to uploaded files if Supabase loses them
kind: plan
delete_when: The copy runs on hosted, a restore of a file from it has been tried, and "Backups and recovery" in docs/operations.md describes it as it is
verified: 2026-12-26 at 9f28bdc
---
# A second copy of uploaded files (checklist #135, from #42)

## The gap today

Supabase backs up the database every day, but not the files in Storage: a restore brings back each file's entry and not the file, so restored documents cannot be opened (`docs/operations.md`, "Backups and recovery"). Rahat keeps files in five private buckets the copy holds (`BUCKETS` in `lib/file-copy/buckets.ts`): `documents`, `admission-documents`, `school-guides`, `workspace-files` and `board-circulars`. A sixth, `feedback-pictures`, is left out on purpose: its pictures are erased after their last day, and nothing is deleted in the copy (`docs/operations.md`, "The feedback pictures bucket"). Production holds none yet, so nothing is at risk today. It must be running before the first real school's files go in.

## What the owner chose (21 December 2026)

- **Where:** one private Amazon S3 bucket in Hyderabad (`ap-south-2`), so the copy stays in India and in a different city from the Mumbai database. The code takes any S3-compatible store through nine settings, so the choice can change later by changing settings, with no code change. Copying the files again to a new place is a one-off job.
- **Lock:** every copied file is kept 60 days (Object Lock, Governance mode, default retention on the bucket), left to Claude's default by the owner.
- **Erased uploads stay in the copy** until someone removes them by hand after the lock ends. Rahat never deletes in the copy.
- **When (22 December 2026):** the Amazon bucket and its keys are set up just before the first school's files go in, not before; production holds only made-up data until then.
- **A copy on the owner's own drive too (22 December 2026):** a script the owner runs on the Mac with the drive plugged in (`npm run copy:files-to-drive -- /Volumes/<drive>/<folder>`, `scripts/copy-files-to-drive.mjs`). It reads Supabase Storage with the secret key from the Mac's shell, writes each file at `<folder>/<bucket>/<same path>`, only adds, never deletes or overwrites, and refuses a folder that does not exist (an unplugged drive). It is a third copy, a convenience: a drive must be remembered and can be lost with the Mac, so it does not replace Amazon once a real school is in.
- **Compliance:** what India's rules ask of a school's software, and whether Hyderabad satisfies it, is being researched separately; this plan changes if that research says otherwise.

## The design

- **What copies it:** a step of Rahat's hourly clock (`lib/file-copy/clock.ts`; `docs/operations.md`, "Rahat's clock"), so there is no new server and no new schedule. Each run lists each of the five buckets in Supabase and the copy's bucket, and copies up to 40 files the copy lacks, newest first. A file's path in the copy is `<bucket>/<same path>`. Rahat never changes a file once it is at its own address, so a name already in the copy is already right. A file that has only come up (the `arriving` folder, `lib/documents/rules.ts`) is left out, here and on the owner's drive: a photo there still holds the place it was taken, and what Rahat keeps of it is copied from its own address. The clock's row in `clock_runs` holds counts only: no file or school names.
- **Nothing in the database:** the two listings are compared each run, so there is no migration and no database slot.
- **Hard to delete:** Amazon lets a key write and read but not delete (no `s3:DeleteObject*`), and Object Lock keeps each object 60 days, so even a leaked key cannot erase the copy inside that window. Rahat's code only lists, reads and writes new names (`If-None-Match: *`). The keys sit only in Vercel's Production settings (`.env.example` names the nine; nothing is printed or logged).
- **A file removed on purpose** (the 30-day erase of an unused working upload, `docs/operations.md`, "The workspace files bucket" and "Rahat's clock") stays in the copy. The copy step must not fail when bytes have gone from Supabase between listing and reading. Wiping test data works on the Supabase project only and never touches the copy.
- **Proof it works:** the clock's row records how many files wait, and a run fails loudly when the copy is more than a day behind (pull request 2). `/api/health` stays as it is: it is public. A restore drill copies one file back and opens it, then is written into "Backups and recovery".

## Cost

Amazon S3 Standard in Asia Pacific costs about US$0.025 per GB-month, US$0.005 per 1,000 writes and listings and US$0.0004 per 1,000 reads (the Singapore rate is the closest published figure read on 21 December 2026; check Hyderabad's in the AWS pricing calculator before relying on it). One school of 20 GB is about US$0.50 a month, and ten schools about US$5. Hourly listing of five buckets is about 3,600 list calls a month, under US$0.02. Reading files back in a restore is charged by Amazon per GB out, once, only in a disaster.

## The account steps (for the owner, in the AWS console)

1. Sign in to AWS (a new account if there is none; an account separate from any Supabase or Vercel login).
2. Switch the region to **Asia Pacific (Hyderabad) ap-south-2**.
3. S3 → Create bucket: name it, for example, `rahat-files-copy-<random letters>`; keep Block all public access ON; turn **Bucket Versioning** on; under Advanced settings turn **Object Lock** on.
4. Open the bucket → Properties → Object Lock → default retention: **Governance mode, 60 days**.
5. IAM → Create user `rahat-copy`, no console access. Attach an inline policy allowing only `s3:ListBucket` on the bucket and `s3:GetObject` and `s3:PutObject` on `bucket/*`. Create an access key (use case "application running outside AWS").
6. Send the access key id and secret through the project's usual secret route (never in chat), and the bucket name. Rahat's team then sets the nine `FILE_COPY_*` settings in Vercel's Production settings and in Supabase's S3 access keys page.

## Build order

1. **Pull request 1:** the copy library and clock step, tests, `.env.example`, the runbook lines. Built with signing on Node's own crypto, so no new dependency. Off until the nine settings are set.
2. **Pull request 2 (built):** the count of files waiting over a day, which makes the run "partial".
3. **After the settings are set:** the restore drill on the local stack with a stand-in copy, then on hosted when the first school is set up (the owner's go).

## Checks the build must pass

- A file in Supabase and not in the copy is copied on the next run, and a second run copies nothing.
- A run with more waiting files than its limit copies the newest ones and reports how many still wait.
- A failed copy of one file is counted and does not stop the others.
- With the settings missing the step does nothing and says so, and never fails the clock.
- The clock's row holds only counts, never a file name or a school.
- A photo that has only come up, with the place it was taken still in it, is never copied.
- The copy is never asked to delete or overwrite anything.
- A file erased at Supabase after it was copied stays in the copy, and a file erased before it was copied is counted as vanished, not as a failure.
