import { describe, expect, it } from "vitest";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { nextgenStatus } from "@/scripts/nextgen/stack.mjs";
import { connectLocal, inTransaction } from "@/scripts/school-import/db.mjs";
import { readPeople } from "@/scripts/school-import/school-signin.mjs";
import { COVER_TEACHER, demoScenario, type AwayDays, type DemoPerson } from "./demo-month";
import { RAHAT_ROUTINE, RAHAT_TEACHER, rahatDays, rahatRegisterJob, writeRahatJobs, type RahatJob, type RegisterChild } from "./demo-rahat-month";
import { MENU_PLACES } from "./quick-links";
import { addDays, simulateYear, type AccountKind } from "./simulated-year";

/**
 * Habits' demo months on NextGen (habits pull request 7; ./demo-month.ts):
 * `npm run habits:demo`, on the Mac, with NextGen's own stack running
 * (docs/operations.md, "NextGen's own local stack"). Never production: it
 * reaches only the stack scripts/nextgen/stack.mjs recognises as NextGen's,
 * through a connection that refuses any database not on this machine.
 *
 * What it does, in order:
 *   1. Finds NextGen's sign-ins: the staff of scripts/nextgen/people.json
 *      (signed in by `npm run school:signin -- scripts/nextgen/people.json`)
 *      and the admin, and what each holds today: the Section they are Class
 *      teacher of, a group they teach; for Rachna Sen (7-B) five other
 *      Sections she covers, one each weekday.
 *   2. Reads the school's breaks and exam weeks from its calendar.
 *   3. Writes each person's visits of the sixty school days before today,
 *      as the recorder would have, in one transaction. A person who already
 *      has visits is left as they are, so running it twice changes nothing.
 *   3b. Gives 4-B's Class teacher a month of marking the register with
 *      Rahat (./demo-rahat-month.ts, #600): a chat, its run and steps on
 *      each of those school days but every sixth, naming each child placed
 *      in 4-B that day with the mark the register holds, and making the
 *      marks of a day the register does not hold yet, as the teacher's
 *      approved card would have, each child present. Left as it is when the
 *      teacher already has Rahat runs.
 *   4. Runs the nightly summary up to last night, as the clock does.
 *   5. Prints, for each person, how many habits Rahat shows and what it
 *      changed for them, and fails if the demo would not show the slots:
 *      a suggested Quick link for everyone with a habit on a page the side
 *      menu does not already hold (Harsh's choice (a), 1 November 2026: a
 *      page the menu holds is never suggested), the cover teacher's
 *      pre-fill and order, and Rahat's offer to keep 4-B's register job as
 *      a skill.
 *
 * Counts and page names only; no key or address with a password is printed.
 */

const SKIP = process.env.SKIP_HABITS_DEMO !== "0";
const STACK = resolve(process.env.HABITS_DEMO_STACK ?? join(homedir(), "Desktop", "Rahat-NextGen", "stack"));
const PEOPLE_FILE = join(process.cwd(), "scripts", "nextgen", "people.json");
const ADMIN = "admin@nextgen.test";
const KINDS: readonly string[] = ["admin", "principal", "teacher", "office", "counselor", "custom"];

const say = (what: string) => console.log(`[habits demo ${new Date().toISOString().slice(11, 19)}] ${what}`);
const indiaToday = () => new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10);

type Pg = Awaited<ReturnType<typeof connectLocal>>;

describe.skipIf(SKIP)("habits' demo months on NextGen (local only)", () => {
  it("gives NextGen's sign-ins their weeks of visits and runs the nightly summary", { timeout: 30 * 60_000 }, async () => {
    const status = nextgenStatus(STACK);
    const db: Pg = await connectLocal(status.DB_URL ?? "postgresql://postgres:postgres@127.0.0.1:54422/postgres");
    try {
      const today = indiaToday();
      const school = (
        await db.query<{ id: string; current_session_id: string | null }>("select id, current_session_id from public.schools where slug = 'nextgen'")
      ).rows[0];
      if (!school?.current_session_id) throw new Error("there is no school at /nextgen with a current session on this stack");

      // 1. The people, and what they hold today.
      const emails = [...readPeople(PEOPLE_FILE).people.filter((p) => p.staff).map((p) => p.email.toLowerCase()), ADMIN];
      const staff = (
        await db.query<{ id: string; user_id: string; role: string; email: string }>(
          `select st.id, st.user_id, st.role, lower(st.email) as email from public.staff st
            where st.school_id = $1 and lower(st.email) = any ($2) and st.user_id is not null
              and (st.left_on is null or st.left_on >= $3)
            order by lower(st.email)`,
          [school.id, emails, today],
        )
      ).rows.filter((s) => KINDS.includes(s.role));
      const missing = emails.filter((e) => !staff.some((s) => s.email === e));
      if (missing.length) say(`left out (no sign-in, or no longer on the staff): ${missing.join(", ")}`);
      expect(staff.length, "nobody to write for: run npm run school:signin -- scripts/nextgen/people.json").toBeGreaterThan(0);

      const people: (DemoPerson & { userId: string })[] = [];
      for (const s of staff) {
        const classSection =
          (
            await db.query<{ section_id: string }>(
              `select ra.section_id from public.responsibility_assignments ra
                 join public.sections sec on sec.id = ra.section_id
                where ra.school_id = $1 and ra.staff_id = $2 and ra.code = 'class_teacher'
                  and ra.valid_from <= $3 and (ra.valid_to is null or ra.valid_to >= $3)
                  and sec.session_id = $4
                order by ra.section_id limit 1`,
              [school.id, s.id, today, school.current_session_id],
            )
          ).rows[0]?.section_id ?? null;
        const group =
          (
            await db.query<{ id: string }>(
              `select g.id from public.teaching_assignments ta
                 join public.teaching_groups g on g.id = ta.teaching_group_id
                where ta.school_id = $1 and ta.staff_id = $2
                  and ta.valid_from <= $3 and (ta.valid_to is null or ta.valid_to >= $3)
                  and g.session_id = $4 and g.closed_on is null
                order by g.id limit 1`,
              [school.id, s.id, today, school.current_session_id],
            )
          ).rows[0]?.id ?? null;
        // Five other Sections for the cover teacher: her own Class's others first.
        const cover =
          s.email === COVER_TEACHER && classSection
            ? (
                await db.query<{ id: string }>(
                  `select sec.id from public.sections sec
                     join public.class_levels cl on cl.id = sec.class_level_id
                    where sec.school_id = $1 and sec.session_id = $2 and sec.id <> $3
                    order by (sec.class_level_id = (select o.class_level_id from public.sections o where o.id = $3)) desc,
                             cl.sort_order, sec.name nulls first, sec.id
                    limit 5`,
                  [school.id, school.current_session_id, classSection],
                )
              ).rows.map((r) => r.id)
            : [];
        people.push({ email: s.email, userId: s.user_id, kind: s.role as AccountKind, classSection, group, cover });
      }

      // 2. The school's own away days, from its calendar.
      const ranges = (
        await db.query<{ kind: string; from: string; to: string }>(
          `select c.kind, c.starts_on::text as "from", c.ends_on::text as "to" from public.calendar_days c
            where c.school_id = $1 and c.removed_at is null and c.whole_school and c.kind in ('closed', 'exam')
              and c.ends_on >= $2 and c.starts_on < $3`,
          [school.id, addDays(today, -200), today],
        )
      ).rows;
      const away: AwayDays = {
        closed: ranges.filter((r) => r.kind === "closed").map(({ from, to }) => ({ from, to })),
        exams: ranges.filter((r) => r.kind === "exam").map(({ from, to }) => ({ from, to })),
      };

      // 3. The visits, for whoever has none yet.
      const already = new Set(
        (
          await db.query<{ user_id: string }>(
            "select distinct user_id from public.habit_visits where school_id = $1 and user_id = any ($2)",
            [school.id, people.map((p) => p.userId)],
          )
        ).rows.map((r) => r.user_id),
      );
      const fresh = people.filter((p) => !already.has(p.userId));
      if (already.size) say(`already have visits, left as they are: ${people.filter((p) => already.has(p.userId)).map((p) => p.email).join(", ")}`);
      const scenario = demoScenario(fresh, today, away);
      const months = simulateYear(scenario);
      const userOf = new Map(fresh.map((p) => [p.email, p.userId] as const));
      say(`writing ${months.visits.length} visits for ${fresh.length} people, from ${scenario.start} to ${months.days.at(-1)?.date ?? "-"}`);
      await inTransaction(db, async () => {
        for (let i = 0; i < months.visits.length; i += 5000) {
          const batch = months.visits.slice(i, i + 5000);
          await db.query(
            `insert into public.habit_visits (school_id, user_id, screen, subject_kind, subject_id, from_screen, visited_at)
             select $1, u, s, k, id, f, at
               from unnest($2::uuid[], $3::text[], $4::text[], $5::uuid[], $6::text[], $7::timestamptz[]) as t(u, s, k, id, f, at)`,
            [
              school.id,
              batch.map((v) => userOf.get(v.person)!),
              batch.map((v) => v.screen),
              batch.map((v) => v.subjectKind),
              batch.map((v) => v.subjectId),
              batch.map((v) => v.fromScreen),
              batch.map((v) => v.at),
            ],
          );
        }
      });

      // 3b. 4-B's Class teacher's month of marking the register with Rahat,
      // on the days the teacher has visits, wherever this run or an earlier one
      // wrote them.
      const rahatTeacher = people.find((p) => p.email === RAHAT_TEACHER && p.classSection !== null);
      const rahatStaff = staff.find((s) => s.email === RAHAT_TEACHER);
      let rahatMonth = false;
      if (!rahatTeacher || !rahatStaff) say(`no month of Rahat jobs: ${RAHAT_TEACHER} has no sign-in or no Section of their own today`);
      else if ((await db.query("select 1 from public.rahat_runs where school_id = $1 and user_id = $2 limit 1", [school.id, rahatTeacher.userId])).rows.length > 0) {
        say(`${RAHAT_TEACHER} already has Rahat runs, left as they are`);
        rahatMonth = true;
      } else {
        const section = rahatTeacher.classSection!;
        const label = (
          await db.query<{ label: string }>(
            `select public.section_label(cl.name, cl.short_name, sec.name) as label from public.sections sec
               join public.class_levels cl on cl.id = sec.class_level_id where sec.id = $1`,
            [section],
          )
        ).rows[0]!.label;
        const visitDays = (
          await db.query<{ day: string }>(
            `select distinct (x.visited_at at time zone 'Asia/Kolkata')::date::text as day from public.habit_visits x
              where x.school_id = $1 and x.user_id = $2 and (x.visited_at at time zone 'Asia/Kolkata')::date < $3::date
              order by 1`,
            [school.id, rahatTeacher.userId, today],
          )
        ).rows.map((r) => ({ date: r.day, kind: "school" as const }));
        const summarised = (await db.query("select 1 from public.habit_summaries where school_id = $1 and user_id = $2 limit 1", [school.id, rahatTeacher.userId])).rows.length > 0;
        const jobs: RahatJob[] = [];
        let made = 0;
        await inTransaction(db, async () => {
          for (const day of rahatDays(visitDays)) {
            // The children placed in the Section that day, in roll order, with the day's mark if the register holds one.
            const onRoll = (
              await db.query<{ id: string; name: string; status: string | null }>(
                `select st.id, st.full_name as name, a.status from public.enrollments e
                   join public.students st on st.id = e.student_id
                   left join public.attendance a on a.student_id = e.student_id and a.day = $3 and a.slot = 'day'
                  where e.school_id = $1 and e.section_id = $2 and e.valid_from <= $3 and (e.valid_to is null or e.valid_to >= $3)
                    and st.archived_at is null
                  order by e.roll_no nulls last, st.full_name, st.id`,
                [school.id, section, day],
              )
            ).rows;
            if (onRoll.length === 0) continue;
            const children: RegisterChild[] = onRoll.map((c) => ({ studentId: c.id, name: c.name, status: (c.status ?? "present") as RegisterChild["status"] }));
            const job = rahatRegisterJob(day, label, children);
            // A day the register does not hold yet: the teacher's approved card marked it.
            for (const c of onRoll.filter((c) => c.status === null)) {
              await db.query(
                `insert into public.attendance (school_id, section_id, student_id, day, status, marked_by, marked_at)
                 values ($1, $2, $3, $4, 'present', $5, $6) on conflict (student_id, day, slot) do nothing`,
                [school.id, section, c.id, day, rahatStaff.id, job.endedAt],
              );
              made += 1;
            }
            jobs.push(job);
          }
          await writeRahatJobs((sql, params) => db.query(sql, params), school.id, rahatTeacher.userId, jobs);
          // Nights already summarised never see these jobs, since the summary
          // goes on from the night after the last one: so a teacher summarised
          // before is summarised again from their first visit (their visits
          // stay; what they pressed on their habits' changes is forgotten).
          if (summarised) {
            await db.query("delete from public.habit_summaries where school_id = $1 and user_id = $2", [school.id, rahatTeacher.userId]);
            await db.query("delete from public.habit_arrangement where school_id = $1 and user_id = $2", [school.id, rahatTeacher.userId]);
          }
        });
        say(
          `${RAHAT_TEACHER}: ${jobs.length} mornings marking ${label}'s register with Rahat, ${made} marks made for days the register did not hold` +
            (summarised ? "; their habits are summarised again from their first visit" : ""),
        );
        rahatMonth = jobs.length > 0;
      }

      // 4. The nightly summary, up to last night, as the clock runs it.
      const night = (
        await db.query<{ r: Record<string, number> }>("select public.habits_nightly($1::date, 100000, now()) as r", [addDays(today, -1)])
      ).rows[0]!.r;
      say(`nightly summary: ${JSON.stringify(night)}`);
      expect(night.behind).toBe(0);

      // 5. What each person will see.
      let failures = 0;
      for (const p of people) {
        const habits =
          (
            await db.query<{ habits: { screen: string }[] }>(
              `select habits from public.habit_summaries
                where user_id = $1 and school_id = $2 order by summarised_on desc limit 1`,
              [p.userId, school.id],
            )
          ).rows[0]?.habits ?? [];
        const shown = habits.length;
        // A habit Rahat could suggest: not the day's register, not a page in the side menu.
        const beyondMenu = habits.filter((h) => h.screen !== "/sections/[sectionId]/attendance" && !MENU_PLACES.includes(h.screen));
        const changes = (
          await db.query<{ key: string; slot: string; screen: string | null }>(
            `select key, value ->> 'slot' as slot, value ->> 'screen' as screen from public.habit_arrangement
              where user_id = $1 and school_id = $2 and kind = 'change' and ended_at is null order by started_at, id`,
            [p.userId, school.id],
          )
        ).rows;
        const links = changes.filter((c) => c.slot === "link").map((c) => c.screen);
        const guesses = changes.filter((c) => c.slot !== "link").map((c) => c.key);
        const none = beyondMenu.length > 0 ? "none" : "none (every usual page is in the side menu)";
        say(`${p.email}: ${shown} habits; Quick links suggested: ${links.join(", ") || none}; switched on: ${guesses.join(", ") || "none"}`);
        if (links.length === 0 && beyondMenu.length > 0) failures += 1;
        if (links.some((l) => l !== null && MENU_PLACES.includes(l))) failures += 1;
        if (p.email === COVER_TEACHER && !(guesses.includes("prefill") && guesses.includes("order"))) failures += 1;
      }
      // Rahat's offer to keep 4-B's register job as a skill, the next time the teacher does it.
      const rahatUser = people.find((p) => p.email === RAHAT_TEACHER)?.userId;
      if (rahatUser && rahatMonth) {
        const offer = (
          await db.query<{ days: number; out_of: number; kept_at: string | null; declined_until: string | null }>(
            "select days, out_of, kept_at, declined_until from public.rahat_skill_offers where user_id = $1 and school_id = $2 and key = $3",
            [rahatUser, school.id, RAHAT_ROUTINE],
          )
        ).rows[0];
        say(`${RAHAT_TEACHER}: Rahat's offer to keep the register job as a skill: ${offer ? `open, done on ${offer.days} of the last ${offer.out_of} days${offer.kept_at ? " (already kept)" : ""}${offer.declined_until ? ` (declined until ${offer.declined_until})` : ""}` : "none"}`);
        if (!offer) failures += 1;
      }
      expect(failures, "someone in the demo would miss a change, or be suggested a page the menu holds, or Rahat would offer no skill; read the lines above").toBe(0);
    } finally {
      await db.end();
    }
  });
});
