/**
 * The staff home page. It says, in plain words, what the signed-in person
 * holds today, from the records step 4b keeps, and since step 5b it leads a
 * teacher to the attendance register:
 *   - "Your class: 8-B" for each Section they are Class teacher of (the
 *     owner's heading, 1 October 2026), with today's attendance so far and
 *     the way into the register;
 *   - "Take attendance for another class": any teacher takes any class's
 *     attendance, such as the teacher who has 8-B in the first period when
 *     its Class teacher is away;
 *   - "What you teach", as plain text until the teaching-group pages come;
 *   - "New in your classes" (docs/admissions.md, step 12): the children who
 *     joined the school, or moved into the class, in the last 30 days, in
 *     their classes or their groups (lib/school/new-in-my-classes.ts).
 * There is no co-class teacher (the owner, 1 October 2026), and no tour
 * (#81). The school comes from the address (#34).
 */

import Link from "next/link";
import { notFound } from "next/navigation";
import { readCount, readData } from "@/lib/supabase/read-guard";
import { staffForPage } from "@/lib/school/staff-actor";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import { sectionLabel } from "@/lib/school/labels";
import { readSchoolSettings } from "@/lib/settings/read";
import { termsFor } from "@/lib/terms";
import { takesAttendance, todayInIndia } from "@/lib/attendance/register";
import { formatDate } from "@/lib/dates";
import { readNewInMyClasses } from "@/lib/school/new-in-my-classes";
import AnotherClass, { type ClassChoice } from "./AnotherClass";
import { homeCopy } from "./home-copy";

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
  // Current today: started, and not ended before today (valid_to is the last day).
  const currentToday = `valid_to.is.null,valid_to.gte.${today}`;

  const [settings, responsibilities, teaching, schoolRow] = await Promise.all([
    readSchoolSettings(supabase, schoolId),
    supabase
      .from("responsibility_assignments")
      .select("id, section_id, sections(name, class_levels(name, short_name))")
      .eq("school_id", schoolId)
      .eq("staff_id", actor.staffId)
      .eq("code", "class_teacher")
      .lte("valid_from", today)
      .or(currentToday)
      .order("valid_from", { ascending: true }),
    supabase
      .from("teaching_assignments")
      .select(
        "id, teaching_groups(kind, name, closed_on, subjects(name), teaching_group_sections(sections(name, class_levels(name, short_name))))",
      )
      .eq("school_id", schoolId)
      .eq("staff_id", actor.staffId)
      .lte("valid_from", today)
      .or(currentToday)
      .order("valid_from", { ascending: true }),
    teacher ? supabase.from("schools").select("current_session_id").eq("id", schoolId).maybeSingle() : null,
  ]);

  const words = homeCopy(termsFor(settings));
  const fresh = await readNewInMyClasses(supabase, { schoolId, staffId: actor.staffId, today });

  const yourClasses = (readData(responsibilities) ?? [])
    .map((r) => ({ id: r.id, sectionId: r.section_id, label: labelOf(r.sections) }))
    .filter((r): r is { id: string; sectionId: string; label: string } => r.label !== null && r.sectionId !== null);

  // Today's register of each of the person's own classes: children placed
  // today, and how many of them are marked.
  const todays = await Promise.all(
    yourClasses.map(async (c) => {
      const [children, marked] = await Promise.all([
        supabase
          .from("enrollments")
          .select("id", { count: "exact", head: true })
          .eq("school_id", schoolId)
          .eq("section_id", c.sectionId)
          .lte("valid_from", today)
          .or(currentToday),
        supabase
          .from("attendance")
          .select("id", { count: "exact", head: true })
          .eq("school_id", schoolId)
          .eq("section_id", c.sectionId)
          .eq("day", today),
      ]);
      return { ...c, children: readCount(children), marked: readCount(marked) };
    }),
  );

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

  const teaches = (readData(teaching) ?? [])
    .map((a) => {
      const g = a.teaching_groups;
      if (!g || g.closed_on) return null;
      const subject = g.subjects?.name ?? "";
      const sections = (g.teaching_group_sections ?? [])
        .map((gs) => labelOf(gs.sections))
        .filter((l): l is string => l !== null)
        .sort();
      return {
        id: a.id,
        label: g.kind === "custom" && g.name ? words.customGroup(g.name, subject) : words.wholeGroup(subject, sections),
      };
    })
    .filter((x): x is { id: string; label: string } => x !== null);

  const nothing = todays.length === 0 && teaches.length === 0 && !teacher;

  return (
    <section className={`${PAGE_GUTTER} py-12 md:py-16`}>
      <h1 className="font-heading font-semibold text-text text-[32px] md:text-[40px] leading-[1.15] tracking-tight">
        {words.title(actor.fullName)}
      </h1>

      {fresh.length > 0 ? (
        <section aria-labelledby="new-children" className="mt-10">
          <h2 id="new-children" className="font-heading font-semibold text-text text-[24px] md:text-[26px]">
            {words.newHeading}
          </h2>
          <p className={`mt-2 text-muted text-[15px] leading-[1.55] ${PROSE}`}>{words.newIntro}</p>
          <ul className="mt-5 grid grid-cols-[repeat(auto-fill,minmax(min(100%,280px),1fr))] gap-3">
            {fresh.map((c) => (
              <li key={c.studentId} className="rounded-md border border-border bg-surface px-5 py-4">
                <Link
                  href={`/${school}/students/${c.studentId}`}
                  className="font-medium text-text text-[17px] underline underline-offset-4 decoration-muted/50 hover:decoration-text"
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

      {nothing ? (
        <p className={`mt-6 text-muted text-[17px] md:text-[18px] leading-[1.55] ${PROSE}`}>{words.nothingYet}</p>
      ) : (
        <div className="mt-10 grid grid-cols-1 lg:grid-cols-2 gap-x-16 gap-y-12">
          {todays.length > 0 ? (
            <div className="space-y-10">
              {todays.map((c) => (
                <div key={c.id}>
                  <h2 className="font-heading font-semibold text-text text-[24px] md:text-[26px]">{words.yourClass(c.label)}</h2>
                  <p className="mt-2 text-text text-[17px] tabular-nums">{words.today(c.marked, c.children)}</p>
                  {teacher ? (
                    <Link
                      href={`/${school}/sections/${c.sectionId}/attendance`}
                      aria-label={words.takeAttendanceFor(c.label)}
                      className="mt-4 inline-flex items-center justify-center min-h-[44px] px-5 rounded-md bg-primary text-on-primary text-[15px] font-medium hover:bg-primary-hover focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2"
                    >
                      {words.takeAttendance}
                    </Link>
                  ) : null}
                </div>
              ))}
            </div>
          ) : null}

          {teacher ? (
            <div>
              <h2 className="font-heading font-semibold text-text text-[22px]">{words.another.heading}</h2>
              <p className={`mt-2 text-muted text-[15px] leading-[1.55] ${PROSE}`}>{words.another.hint}</p>
              {choices.length > 0 ? (
                <AnotherClass slug={school} choices={choices} words={words.another} />
              ) : (
                <p className="mt-4 text-text text-[16px]">{words.another.none}</p>
              )}
            </div>
          ) : null}

          {teaches.length > 0 ? (
            <div>
              <h2 className="font-heading font-semibold text-text text-[22px]">{words.teachHeading}</h2>
              <ul className="mt-4 space-y-2 text-text text-[17px]">
                {teaches.map((g) => (
                  <li key={g.id}>{g.label}</li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      )}
    </section>
  );
}
