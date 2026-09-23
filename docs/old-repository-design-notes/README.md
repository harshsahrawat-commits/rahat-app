# Design notes from the old repository

Rahat was first built in an older repository, `harshsahrawat-commits/rahat`.
Its design notes, called ADRs ("architecture decision records"), explained why
the hardest parts of Rahat work the way they do. This repository's code still
cites six of them, as "ADR 0006", "ADR 0012" and so on: **each of those pointers
means the file of that number in this folder.**

## Where they came from

The six files were copied word for word from the old repository's `docs/adr/`
folder at commit `95c203e`, the last commit before that repository's own PR #183
(its "Phase 4 cutover", 1 August 2026) deleted the folder. On 23 September 2026
the owner allowed these six files, and nothing else, to be read from the old
repository (#100). The notes they link to (0003, 0004 and 0010) and the working
documents they mention (under `docs-scratch/`, and research drafts) were not
brought over and are not in this repository.

## How to read them

- **The original text is kept word for word.** Each note opens with "About this
  copy". Every claim was checked against this repository's code and local
  database on 23 September 2026, and where one no longer holds, a note marked
  **Today (23 September 2026)** follows it. A claim without a note was found
  true.
- **The code is the source of truth**, and for how Rahat models a school
  (academic sessions, Classes, Sections, teaching groups, Class teachers, the
  admin), `docs/school-architecture.md` is the current design. Where a note and
  either of them disagree, the note is out of date.
- **Numbers belong to the old repository.** Its PR and issue numbers, its
  milestones (M0 to M6), the "Phase 1" to "Phase 4" of its "parent program"
  (P1.1, P1.3 and so on are items of Phase 1), and "red-team", "locked
  decision" and "gotcha" numbers all refer to that repository or to its review
  lists. They do not match this repository's issues. Where this repository's
  own code or comments cite such a number, they write "old repository PR #N".

## The six notes

| Note | What it decided | Still true today? | Cited by |
|---|---|---|---|
| [0006](0006-knowledge-base-architecture.md) Knowledge base architecture | Rahat is an exact record in Postgres, with provenance, an append-only change log and documents as evidence; any AI search layer comes later, built from that record | The shape holds. History is kept in the database only for marks and attendance; "tap a value, see its source" and government exports are not built; there is no point-in-time recovery | 3 migrations |
| [0007](0007-school-selection-web-address.md) The school in the web address | The school is part of every staff page's address (`/dev-school/...`), and a school a person does not belong to shows nothing | Holds for the address and the not-found view; most pages still use the person's first school rather than the address (#34, step 5) | `app/[school]/layout.tsx`, `lib/supabase/access.ts`, `lib/supabase/middleware.ts` |
| [0008](0008-division-from-grade.md) Primary or secondary ("division") | Every class is primary or secondary by its Class number, and that split is what a teacher can reach | The split still decides marks, attendance and changes to a child; identity and parents' contacts are school-wide (0011) and health is principal and counsellor only. No record of who viewed what. See `docs/school-architecture.md` part 14 and #64 | `lib/division.ts`, 4 migrations, the tenant-isolation tests |
| [0009](0009-defer-enrollments-split-in-first-slice.md) When the enrollments split was built | A child's permanent record and their class places were split in their own step, not inside the first form-reading work | Done as described. Nothing yet ends or moves a place; that is step 5 | `app/[school]/tasks/TaskGroup.tsx`, `lib/ingestion/triage.ts` |
| [0011](0011-school-wide-identity-reads.md) Reading children school-wide | Every staff member may read every child's identity in the school; who may change what should follow who is responsible | The reading rule holds. The "who is responsible" writing rules are not built (steps 4 and 5, #64) | Tasks and Students screens, the form reader, 4 migrations, the tenant-isolation tests |
| [0012](0012-self-verifying-triage-engine.md) The self-verifying form reader | Clean forms add or update a child by themselves; every doubt becomes a task for a person; nothing shows as confirmed unless a person confirmed it | Holds, with changes noted: the name-level "unconfirmed" tag is hidden for now, "Keep it on file" uses the old "reviewed" status, parents are not staff | The form-reading code, Tasks, Documents, 4 migrations, the tenant-isolation tests |

## Migrations that cite these notes

Migrations cannot be edited once they are final (`CLAUDE.md`), so their
comments keep pointing here:

- **0006:** `20260628130000_events_ledger.sql`, `20260629120000_documents_evidence.sql`, `20260629130000_consents.sql`
- **0008:** `20260627120001_school_tenant_tables.sql`, `20260627120002_add_school_columns.sql`, `20260627120005_school_rls_policy_swap.sql`, `20260720120000_events_division_scoped_read.sql`
- **0011:** `20260704120000_students_read_school_wide.sql`, `20260706130000_student_claims.sql`, `20260727120000_guardians_policy_narrowing.sql`, `20260801220000_provenance_and_ledger_floors.sql`
- **0012:** `20260706120000_verification_tasks.sql`, `20260706130000_student_claims.sql`, `20260706140000_ingestion_commit.sql`, `20260801220000_provenance_and_ledger_floors.sql`

## Found while checking

Checking these notes turned up one gap that no issue covered: a staff sign-in
can permanently delete a child, with all their marks and attendance, or change
or delete a form's record, through a direct request to the database (#146).
On 23 September 2026 the owner planned the fix into step 5 of
`docs/school-architecture.md` ("A child is never deleted").
