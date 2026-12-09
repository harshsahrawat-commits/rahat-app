import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { screensAdapt } from "@/lib/habits/adapts";
import { HABITS_PAGE_COPY as COPY } from "@/lib/habits/arrangement";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import { staffForPage } from "@/lib/school/staff-actor";
import { AdminExits, ChangeItem, Exits, HabitItem } from "./HabitsControls";
import { readHabitsExit, readHabitsPage } from "./read";

// "How Rahat arranges your screens" (habits, capability 4; docs/habits.md,
// decisions 10, 14 and 16), reached from My details and from the one-time
// notice: everything Rahat changed for the person with "Put it back", every
// habit it noticed with "Forget this", and the two exits kept apart. During
// the person's first month it says only that Rahat is learning. The person's
// own rows alone: nobody else sees this page, the admin included. The admin's
// own screens never change by themselves (audit F-254), so their page says so
// in place of the lists and keeps only "Forget everything", which still
// removes what Rahat records of their visits; nothing else is read for them.
// The [school] layout above has already turned away anyone not of the school.
export const metadata: Metadata = { title: `${COPY.title} — Rahat` };

export default async function HabitsPage({ params }: { params: Promise<{ school: string }> }) {
  const { school } = await params;
  const actor = await staffForPage(school);
  if (!actor) notFound();
  const adapts = screensAdapt(actor.role);
  const page = adapts
    ? await readHabitsPage(actor.supabase, actor.schoolId, school)
    : { exit: await readHabitsExit(actor.supabase, actor.schoolId), learning: false, changes: [], habits: [] };
  // Rahat's lists, unless an exit is in force or the person's month is not
  // over and nothing has been noticed or changed yet.
  const quiet = page.learning && page.changes.length === 0 && page.habits.length === 0;
  // For the admin, "Stop changing my screens" means nothing, so only "Forget everything" turns anything off.
  const off = adapts ? page.exit !== null : page.exit === "forget_everything";

  return (
    <div className={`${PAGE_GUTTER} py-8 sm:py-12`}>
      <p>
        <Link href={`/${school}/me`} className="text-[15px] text-muted underline underline-offset-4 decoration-muted/40 hover:text-text">
          ← {COPY.back}
        </Link>
      </p>
      <h1 className="mt-3 font-heading font-semibold text-text text-[32px] leading-[1.15]">{COPY.title}</h1>
      <p className={`mt-3 text-muted text-[18px] leading-[1.55] ${PROSE}`}>{adapts ? COPY.intro : COPY.staysFixed}</p>

      {adapts && page.exit === null && quiet ? (
        <p className={`mt-8 text-text text-[18px] leading-[1.55] ${PROSE}`}>{COPY.learning}</p>
      ) : null}

      {adapts && page.exit === null && !quiet ? (
        <div className="mt-10 grid grid-cols-1 gap-x-16 gap-y-12 xl:grid-cols-2">
          <section aria-labelledby="changes">
            <h2 id="changes" className="font-heading font-semibold text-text text-[26px]">
              {COPY.changes.heading}
            </h2>
            {page.changes.length > 0 ? (
              <ul className="mt-5 divide-y divide-border rounded-md border border-border bg-surface">
                {page.changes.map((c) => (
                  <ChangeItem key={c.id} id={c.id} what={c.what} why={c.why} />
                ))}
              </ul>
            ) : (
              <p className="mt-3 text-muted text-[18px]">{page.learning ? COPY.learning : COPY.changes.none}</p>
            )}
          </section>

          <section aria-labelledby="noticed">
            <h2 id="noticed" className="font-heading font-semibold text-text text-[26px]">
              {COPY.habits.heading}
            </h2>
            <p className={`mt-2 text-muted text-[15px] leading-[1.5] ${PROSE}`}>{COPY.habits.hint}</p>
            {page.habits.length > 0 ? (
              <ul className="mt-5 divide-y divide-border rounded-md border border-border bg-surface">
                {page.habits.map((h) => (
                  <HabitItem key={h.key} schoolId={actor.schoolId} habitKey={h.key} words={h.words} />
                ))}
              </ul>
            ) : (
              <p className="mt-3 text-muted text-[18px]">{COPY.habits.none}</p>
            )}
          </section>
        </div>
      ) : null}

      <section aria-labelledby="turn-off" className="mt-12">
        <h2 id="turn-off" className="font-heading font-semibold text-text text-[26px]">
          {off ? COPY.exits.offHeading : COPY.exits.heading}
        </h2>
        {adapts ? (
          <Exits schoolId={actor.schoolId} exit={page.exit} />
        ) : (
          <AdminExits schoolId={actor.schoolId} forgotten={page.exit === "forget_everything"} />
        )}
      </section>
    </div>
  );
}
