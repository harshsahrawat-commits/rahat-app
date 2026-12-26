---
name: verify
description: Check a change in Rahat the way a school would meet it, from the quick checks before a commit to walking the changed screens in a real browser. Use before each commit, before pushing, before merging, and whenever asked to verify, test or look at a change.
---

# Verify a change in Rahat

Asked to verify a change, do all three parts below that apply. Before a commit, only the first. The rules behind these steps (what must be tested, what needs the owner) are in `CLAUDE.md`, "Tests and checks"; this file is how to do them.

## Before each commit (about two minutes)

```sh
npm run typecheck
npx eslint <the files you changed>
npx vitest related --run <the files you changed>
```

One test: `npx vitest run path/to/file.test.ts -t "name"`.

## Before pushing

```sh
npm run typecheck
npm run lint
npm test
npm run migrations:checksums -- --check
npm run build
```

In the cloud, `start-in-the-cloud.sh` (below) already runs the build, so it stands in for the last line.

**A change under `supabase/`, or to a rule a database function also decides, also needs the tenant-isolation suite.** Give it a database of its own, because it drops the `auth`, `storage` and `public` schemas; it refuses the local stack's port 54322. In the cloud, run `start-in-the-cloud.sh` first: it starts Docker.

```sh
docker run --rm -d --name rahat-rls -e POSTGRES_PASSWORD=postgres -p 127.0.0.1:55432:5432 postgres:17
until docker exec rahat-rls pg_isready -q -h 127.0.0.1; do sleep 1; done
RLS_TEST_DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:55432/postgres npm run test:rls
docker stop rahat-rls
```

## Once, before merging: use it in a real browser

For any change that affects what a person sees or does. Always on a production build, which shows what `next dev` hides.

**1. Start Rahat with Dev School, the made-up school.** In a cloud thread, about five minutes the first time, so run it in the background:

```sh
.claude/skills/verify/start-in-the-cloud.sh                  # start, or rebuild after a change, supabase/ included
.claude/skills/verify/start-in-the-cloud.sh --fresh-school   # also put the school back to supabase/seed.sql
```

On the Mac, follow `README.md`, "Setup", then `npm run build && npm start`, always on port 3000. `README.md`, "Signing in locally", names the accounts.

**2. Walk the journeys the change touches** (`docs/user-journeys.md` lists them), on a fresh school, since a journey changes the school as it goes:

```sh
npm run journeys -- -g "sick day"
```

**3. Look at the changed screen yourself, signed in as each kind of user it touches.** In the cloud, write a throwaway journey, `journeys/look.journey.ts`, and delete it afterwards, never commit it. The people are `PEOPLE` in `journeys/kit.ts`.

```ts
import { SCHOOL, step, test } from "./kit";

test("Look: Priya's Home page", async ({ cast }) => {
  const priya = await cast.as("priya");
  await step("Priya opens her Home page", async () => {
    await priya.goto(SCHOOL);
    await priya.getByRole("heading", { level: 1 }).waitFor();
    await priya.screenshot({ path: "journeys/results/look-1440.png" });
    await priya.setViewportSize({ width: 2000, height: 1100 });
    await priya.screenshot({ path: "journeys/results/look-2000.png" });
  });
});
```

Run it with `npm run journeys -- -g "Look:"`, then open the pictures and read them: the words, what is cut off, what is empty that should not be. Press what the change added, and try it as someone who should not have it. On the Mac, use Claude in Chrome; if it is not connected, say so and use the throwaway journey.

**4. After merging, open the live site** (`userahat.com`, `app.userahat.com`), only the pages that open without signing in. If the thread's network refuses the two addresses, say so and leave the check marked as not run. The website has its own list: `docs/marketing-website.md`, "Release checks".

## What passing looks like

Every command ended with no failure, and you saw the changed screen do what the plan's checks say, as each person it touches. Put it in the pull request as plain sentences, each with passed or failed: "Tarun saves 4-A's attendance register and Pooja sees Aarav on leave: passed." A check that could not run is written as not run, with the reason, never as passed.

A failure is never run again to look for a pass: find the cause.

## Traps

- `npm test` says it passed while it skips every `*.integration.test.ts`: those run only with `RLS_TEST_DATABASE_URL` set.
- A file named `.test.tsx` never runs; name it `.test.ts`.
- A cloud thread has no model, speech or email keys, so Rahat's answers in the Ask Rahat bar cannot be checked there: check those on the Mac, or say they were not checked. A paid test follows `CLAUDE.md`'s limit.
- A cloud thread cannot reach Cloudflare, so the robot check on the sign-in page and on the public forms (the waitlist, a school's admission form and its Resend code) cannot be checked there. The cloud start switches the sign-in one off in its own copy of the settings; the forms ask Cloudflare themselves, so sending one is refused with "We couldn't check that you're a person" and nothing is saved. Check both on the Mac's local stack: for a pull request that reaches the sign-in page, signing in works and a request for a code without a token is refused (400 `captcha_failed`); for one that reaches a public form, sending it works (`docs/operations.md`, "The robot check on sign-in" and "The robot check on the public forms").
- After a code change, run the start script again: the browser otherwise shows the old build.
