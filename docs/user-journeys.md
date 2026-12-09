---
purpose: What the user journeys are, which journeys exist, how they run, and how they stay true to the product
read_when: Changing a screen a journey walks, adding a flow, or running, adding or fixing a user journey
kind: living
verified: 2026-12-09 at 6f4d638
---
# The user journeys

The user journeys are Rahat's standing end-to-end tests: Claude walks the key
journeys of a school's day in a real browser, the way a person uses Rahat,
with the made-up people of Dev School (`supabase/seed.sql`). Unit tests and
the tenant-isolation suite check pieces; a journey checks that the pieces
still add up for a person, so a change that quietly breaks an older journey
shows up before it merges.

The owner chose them on 9 December 2026 ("go as recommended" on the plan's
three questions): the fourteen journeys below as the first set; a check on
GitHub's machines that warns for a trial week and then stops merges; at
night, while the repository is private, pull requests skip it and one run
each morning checks `main`. The journeys and their kit come first; the check
that runs them on every pull request comes in the next pull request of the
same plan, and until then they run by hand (below).

## The journeys

Each journey is one test whose title is its scene. Every step is a plain
sentence, and a failure names the step that broke ("Step 4: Tarun marks
Aarav on approved leave, Kabir absent and Diya present: ..."). What a journey
expects comes from a decision already recorded, never from what the code
happens to do; changing an expected answer needs that decision named in the
pull request. Each journey names the screens it walks by their routes in
the product map (`walks()` in `journeys/kit.ts`).

| # | Journey | File | Built |
| --- | --- | --- | --- |
| 1 | A child's sick day reaches the attendance register: Pooja (parent; mother of Aarav in 4-A) tells the school Aarav is unwell, Tarun (teacher; Class teacher of 4-A) saves 4-A's attendance register with Aarav on approved leave, Priya (principal) sees it taken, Pooja sees Aarav on leave | `journeys/teachers.journey.ts` | Yes |
| 4 | A test's marks reach families only when shared: Tarun adds "Unit test 3" out of 25 for 4-A Mathematics; Pooja sees no mark until Publish and Share, then Aarav's; Priya sees the test on 4-A's page | `journeys/teachers.journey.ts` | Yes |
| 14 | The doors stay shut: Omar (principal at Other School) on Dev School's Students page, Pooja on Diya's page, a visitor not signed in on Dev School's home | `journeys/doors.journey.ts` | Yes |

Journeys 2, 3, 5 to 13 follow in the next pull requests of the same plan.

## The kit

`journeys/kit.ts` is the one way every journey, and any walk-through of a
single change, uses the running app: `cast.as("tarun")` opens a browser at
1440 px with that person signed in by the six-digit code from the test
mailbox, behind a stand-in for Cloudflare's robot check; `cast.visitor()`
opens one with nobody signed in; `step()` names each step. Every run keeps a
picture of each person's last screen, and a failed journey keeps a short
video of each person's screen too.

A failed journey is never run again to look for a pass (`retries: 0` in
`journeys/playwright.config.ts`, the owner's rule of 8 December 2026): one
that fails only sometimes is a bug to find.

## Today is a school day

Journeys take the attendance register today, so a run on a Sunday, a
Saturday the school takes off or a holiday would fail for the wrong reason.
Before they start, `journeys/school-day.ts` asks Rahat's own calendar rule
(`schoolDay()` in `lib/calendar/days.ts`) whether today is open for each
Class of Dev School, and when it is not, adds what an admin would: the
school's week ("every Saturday open", the old rule's own week) when the
session has none, as the seed has none; a working day for today for the
whole school; and one for any Class a holiday of its own still closes. It
writes only to the local test stack's database and refuses any other
address (`journeys/school-day-rule.ts`, tested in `school-day-rule.test.ts`).

## Running them

On the local stack and a production build on port 3000. The kit stands in
for Cloudflare's robot check on the sign-in page; Auth accepts the stand-in's
token through the always-pass test secret in `supabase/config.toml`, which
needs the internet. On a machine that cannot reach Cloudflare (a cloud
container), start the stack from a copy of `supabase/` whose
`[auth.captcha]` has `enabled = false`, never by changing the repository's
own file.

```sh
supabase db reset          # a fresh Dev School: journeys change it as they go
npm run build && npm start
npm run journeys           # all of them, one at a time
npm run journeys -- -g "sick day"   # one journey, by words of its title
```

`JOURNEY_BASE_URL`, `JOURNEY_DATABASE_URL` and `JOURNEY_MAILBOX_URL` point a
run elsewhere on the same machine. Results and pictures go to
`journeys/results/`, which Git ignores. No journey calls Claude, JEV or
Sarvam, so a run spends nothing on models.
