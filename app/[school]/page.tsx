/**
 * The staff home page: one page for every member of staff (the owner, 26
 * October 2026), which Rahat fills from what the person holds, the same in
 * every school. It says, in plain words:
 *   - "Waiting for you": everything that needs the person, in its order
 *     (Urgent, Due soon, then the rest), the list the bell in the side menu
 *     counts (./waiting.ts, lib/waiting/items.ts). Today it holds the day's
 *     register of each class they are Class teacher of ("Your class: 8-B",
 *     the owner's heading of 1 October 2026), until every child is marked,
 *     and the admissions work; notices and requests join it later;
 *   - "Take attendance for another class", a small action under it: any
 *     teacher takes any class's attendance, such as the teacher who has 8-B
 *     in the first period when its Class teacher is away;
 *   - "New in your classes" (docs/admissions.md, step 12): the children who
 *     joined the school, or moved into the class, in the last 30 days, in
 *     their classes or their groups (lib/school/new-in-my-classes.ts);
 *   - "Your responsibilities" (./my-responsibilities.ts): everything they
 *     hold today, the subjects they teach with their Sections among them, so
 *     they can ask the admin to put right anything missing.
 * "For your information" takes the place of "New in your classes" next (the
 * owner, 26 and 27 October 2026; docs/build-plan.md, step 1). There is no
 * co-class teacher (the owner, 1 October 2026), and no tour (#81). The school
 * comes from the address (#34).
 */

import Link from "next/link";
import { notFound } from "next/navigation";
import { readData } from "@/lib/supabase/read-guard";
import { staffForPage } from "@/lib/school/staff-actor";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import { sectionLabel } from "@/lib/school/labels";
import { readSchoolSettings } from "@/lib/settings/read";
import { termsFor } from "@/lib/terms";
import { takesAttendance, todayInIndia } from "@/lib/attendance/register";
import { formatDate } from "@/lib/dates";
import { readNewInMyClasses } from "@/lib/school/new-in-my-classes";
import { BELL_COPY } from "@/lib/waiting/items";
import WaitingCard from "@/components/app/WaitingCard";
import { readResponsibilityKinds } from "./admin/staff/read";
import { readStaffWork } from "./admin/staff/work-read";
import AnotherClass, { type ClassChoice } from "./AnotherClass";
import { homeCopy } from "./home-copy";
import { responsibilityLines } from "./my-responsibilities";
import { staffWaiting } from "./waiting";

type ClassNames = { name: string; short_name: string } | null;
type SectionNames = { name: string | null; class_levels: ClassNames } | null;

function labelOf(section: SectionNames): string | null {
  if (!section?.class_levels) return null;
  return sectionLabel(
    { name: section.class_levels.name, shortName: section.class_levels.short_name },
    section.name,
  );
}

export default async function DashboardPage({ params }: { params: Promise<{ school: string }> }) {
  const { school } = await params;
  const actor = await staffForPage(school);
  if (!actor) notFound();
  const { supabase, schoolId } = actor;
  const teacher = takesAttendance(actor);

  const today = todayInIndia();

  // The same list the bell counts, read once for the request (./waiting.ts).
  const [settings, kinds, schoolRow, waiting] = await Promise.all([
    readSchoolSettings(supabase, schoolId),
    readResponsibilityKinds(supabase, schoolId),
    teacher ? supabase.from("schools").select("current_session_id").eq("id", schoolId).maybeSingle() : null,
    staffWaiting(school),
  ]);
  if (!waiting) notFound();
  const [work, fresh] = await Promise.all([
    readStaffWork(supabase, schoolId, new Map(kinds.map((k) => [k.code, k.label] as const)), actor.staffId),
    readNewInMyClasses(supabase, { schoolId, staffId: actor.staffId, today }),
  ]);
  const mine = work.get(actor.staffId) ?? { teaching: [], duties: [] };

  const words = homeCopy(termsFor(settings));
  const held = responsibilityLines(mine, words.responsibilities, new Map(kinds.map((k, i) => [k.code, i] as const)), today);

  // Every Section of the current session, for "another class", in the
  // school's order of Classes.
  let choices: ClassChoice[] = [];
  const currentSession = schoolRow ? readData(schoolRow)?.current_session_id : null;
  if (teacher && currentSession) {
    const sections =
      readData(
        await supabase
          .from("sections")
          .select("id, name, class_levels(name, short_name, sort_order)")
          .eq("school_id", schoolId)
          .eq("session_id", currentSession),
      ) ?? [];
    choices = sections
      .filter((s) => s.class_levels)
      .sort(
        (a, b) =>
          a.class_levels!.sort_order - b.class_levels!.sort_order ||
          (a.name ?? "").localeCompare(b.name ?? "", "en", { numeric: true }),
      )
      .map((s) => ({ id: s.id, label: labelOf(s)!, group: s.class_levels!.name }));
  }

  return (
    <section className={`${PAGE_GUTTER} py-12 md:py-16`}>
      <h1 className="font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight">
        {words.title(actor.fullName)}
      </h1>

      <div className="mt-10 grid grid-cols-1 gap-x-16 gap-y-12 xl:grid-cols-[minmax(0,1fr)_minmax(320px,400px)]">
        <div className="min-w-0 space-y-12">
          <section aria-labelledby="waiting">
            <h2 id="waiting" className="font-heading font-semibold text-text text-[26px]">
              {BELL_COPY.heading}
            </h2>
            {waiting.items.length > 0 ? (
              <ul className="mt-5 divide-y divide-border rounded-md border border-border bg-surface">
                {waiting.items.map((item) => (
                  <WaitingCard key={item.key} item={item} today={waiting.today} />
                ))}
              </ul>
            ) : (
              <p className="mt-3 text-text text-[18px] leading-[1.55]">{BELL_COPY.none}</p>
            )}

            {/* A small action under the list, not a list item: any teacher
                takes any class's attendance, when its Class teacher is away. */}
            {teacher ? (
              <details className="mt-4">
                <summary className="inline-flex min-h-[44px] cursor-pointer items-center text-[16px] font-medium text-primary underline decoration-primary/40 underline-offset-4 hover:decoration-primary">
                  {words.another.heading}
                </summary>
                <div className="mt-1">
                  <p className={`text-muted text-[15px] leading-[1.55] ${PROSE}`}>{words.another.hint}</p>
                  {choices.length > 0 ? (
                    <AnotherClass slug={school} choices={choices} words={words.another} />
                  ) : (
                    <p className="mt-4 text-text text-[18px]">{words.another.none}</p>
                  )}
                </div>
              </details>
            ) : null}
          </section>

          {fresh.length > 0 ? (
            <section aria-labelledby="new-children">
              <h2 id="new-children" className="font-heading font-semibold text-text text-[26px]">
                {words.newHeading}
              </h2>
              <p className={`mt-2 text-muted text-[15px] leading-[1.55] ${PROSE}`}>{words.newIntro}</p>
              <ul className="mt-5 grid grid-cols-[repeat(auto-fill,minmax(min(100%,280px),1fr))] gap-3">
                {fresh.map((c) => (
                  <li key={c.studentId} className="rounded-md border border-border bg-surface px-5 py-4">
                    <Link
                      href={`/${school}/students/${c.studentId}`}
                      className="font-medium text-text text-[18px] underline underline-offset-4 decoration-muted/50 hover:decoration-text"
                    >
                      {c.name}
                    </Link>
                    <p className="mt-1 text-muted text-[15px]">
                      {c.sectionLabel}
                      {c.yourClass ? ` · ${words.yourClassTag}` : ""}
                    </p>
                    <p className="mt-1 text-text text-[15px]">
                      {c.kind === "moved"
                        ? words.moved(c.movedFrom ?? "", formatDate(c.since))
                        : `${words.joined(formatDate(c.since))}${c.midSession ? `, ${words.midSession}` : ""}`}
                    </p>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </div>

        <section aria-labelledby="your-responsibilities" className="min-w-0">
          <h2 id="your-responsibilities" className="font-heading font-semibold text-text text-[26px]">
            {words.responsibilities.heading}
          </h2>
          {held.length > 0 ? (
            <ul className="mt-5 divide-y divide-border rounded-md border border-border bg-surface">
              {held.map((r) => (
                <li key={r.key} className="px-5 py-4">
                  <p className="font-medium text-text text-[18px] leading-[1.4]">{r.what}</p>
                  {r.where ? <p className="mt-1 text-muted text-[15px] leading-[1.5]">{r.where}</p> : null}
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-text text-[18px] leading-[1.55]">{words.responsibilities.none}</p>
          )}
          <p className="mt-4 text-muted text-[15px] leading-[1.55]">{words.responsibilities.check}</p>
        </section>
      </div>
    </section>
  );
}
