/**
 * Marks, from the side menu: it first asks "Which class's marks do you want to
 * see or edit?" and lists only what the person is responsible for (the owner,
 * 29 October 2026). Picking one opens it.
 *
 * "Your teaching" lists each group whose tests the person adds and whose
 * marks they enter (groups_i_mark: they teach it today and hold "enter
 * marks" there; #64). Someone with a single choice goes straight to it, since
 * a question with one answer only slows them down. A Class teacher's own
 * Section is not here: it is in "Your Class" (the owner, 29 October 2026).
 *
 * The school comes from the address (#34); every read that fails reaches the
 * "couldn't load" screen, never an empty list (#75).
 */

import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { staffForPage } from "@/lib/school/staff-actor";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import { MARKS_COPY as COPY } from "./copy";
import { readMarkGroups } from "./read";

export const metadata: Metadata = { title: COPY.tabTitle };

export default async function MarksPage({ params }: { params: Promise<{ school: string }> }) {
  const { school } = await params;
  const actor = await staffForPage(school);
  if (!actor) notFound();

  const groups = await readMarkGroups(actor);
  const only = groups.length === 1 ? groups[0] : undefined;
  if (only) redirect(`/${school}/marks/groups/${only.id}`);

  return (
    <section className={`${PAGE_GUTTER} py-10 md:py-14`}>
      <h1 className="font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight">{COPY.title}</h1>
      {groups.length === 0 ? (
        <div className={`mt-4 ${PROSE}`}>
          <p className="text-text text-[18px] leading-[1.55]">{COPY.nothing}</p>
          <p className="mt-2 text-muted text-[18px] leading-[1.55]">{COPY.nothingHint}</p>
        </div>
      ) : (
        <>
          <p className="mt-3 text-text text-[20px] leading-[1.4]">{COPY.question}</p>
          <div className="mt-8">
            <h2 className="font-heading font-semibold text-text text-[24px]">{COPY.yourTeaching}</h2>
            <p className={`mt-1 text-muted text-[15px] ${PROSE}`}>{COPY.yourTeachingHint}</p>
            {/* The whole width (#94): two columns on a laptop, three or four on a large monitor. */}
            <ul className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
              {groups.map((g) => (
                <li key={g.id}>
                  <Link
                    href={`/${school}/marks/groups/${g.id}`}
                    className="flex min-h-[64px] items-center rounded-md border border-border bg-bg px-4 py-3 text-[18px] font-medium text-text hover:border-muted hover:underline underline-offset-4 decoration-muted focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2"
                  >
                    {g.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </>
      )}
    </section>
  );
}
