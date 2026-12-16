/**
 * One child's attendance (Harsh, 16 December 2026, answer (a)): where an
 * attendance line on the child's memory page ("Absent on 4 of the last 6
 * Mondays", a long absence, attendance under the Class's rule) leads, so a
 * teacher can see which days the line counts without opening the class
 * attendance page one day at a time.
 *
 * The child's marked days of one school year, newest first, month by month,
 * with the line's own days marked "Counted". Every member of staff of the
 * school finds the child (as on the child's page), and the database hands
 * each of them only the marks they may read (attendance_read): someone it
 * gives none is told there are no days they can see. The line comes from
 * ?line= and shows only while the database still shows it to this reader,
 * and only to the people the child's page shows "What the numbers show" to:
 * whoever the details rule reaches for the child, and the admin
 * (lib/memory/child-attendance.ts). View-only. A failed read reaches the
 * "couldn't load" screen (#75).
 */

import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CHILD_ATTENDANCE_PAGE_COPY as COPY, readChildAttendance } from "@/lib/memory/child-attendance";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import { isUuid } from "@/lib/school/sessions";
import { codesForChild, staffForPage } from "@/lib/school/staff-actor";
import { isAdminRole } from "@/lib/roles";
import { readData } from "@/lib/supabase/read-guard";

export const metadata: Metadata = { title: "Attendance" };

export default async function ChildAttendancePage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string; studentId: string }>;
  searchParams: Promise<{ line?: string | string[] }>;
}) {
  const { school, studentId } = await params;
  const { line: asked } = await searchParams;
  if (!isUuid(studentId)) notFound();
  const actor = await staffForPage(school);
  if (!actor) notFound();
  const { supabase, schoolId } = actor;

  const student = readData(await supabase.from("students").select("id, full_name").eq("id", studentId).eq("school_id", schoolId).maybeSingle());
  if (!student) notFound();
  const name = student.full_name;
  const first = name.trim().split(/\s+/)[0] || name;
  const lineId = typeof asked === "string" && isUuid(asked) ? asked : null;
  // The child's page shows pattern lines only to whoever the details rule reaches for the child, and the admin (memoryShown).
  const readsMemory = isAdminRole(actor.role) || (await codesForChild(actor, studentId)).includes("pupils.details");
  const view = await readChildAttendance(supabase, schoolId, studentId, first, lineId, readsMemory);

  return (
    <section className={`${PAGE_GUTTER} py-10 md:py-14`}>
      <Link href={`/${school}/students/${studentId}`} aria-label={COPY.backAria(name)} className="text-[15px] text-muted underline decoration-muted/40 underline-offset-4 hover:text-text">
        {COPY.back(name)}
      </Link>
      <h1 className="mt-3 font-heading text-[32px] font-semibold leading-[1.15] tracking-tight text-text">{COPY.heading(first)}</h1>

      {view.line ? (
        <div className={`mt-4 space-y-1 ${PROSE}`}>
          {view.line.shown ? (
            <>
              <p className="text-[15px] text-muted">{COPY.lineIntro}</p>
              <p className="text-[18px] leading-[1.5] text-text">{view.line.text}</p>
              <p className="text-[15px] text-muted">{COPY.lineHint}</p>
            </>
          ) : (
            <p className="text-[18px] leading-[1.5] text-text">{view.line.text}</p>
          )}
        </div>
      ) : null}

      {view.empty ? (
        <p className={`mt-8 text-[18px] text-text ${PROSE}`}>{view.empty}</p>
      ) : (
        <>
          <p className={`mt-6 text-[15px] text-muted ${PROSE}`}>{COPY.hint}</p>
          <p className="mt-2 flex flex-wrap gap-x-6 text-[16px] text-text tabular-nums">
            {view.totals.map((t) => (
              <span key={t.label}>
                {t.label}: {t.count}
              </span>
            ))}
          </p>
          {/* The whole width (owner's rule; issue #94): a month to a column, three on a laptop, four on a large monitor. */}
          <div className="mt-8 grid gap-x-10 gap-y-10 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
            {view.months.map((month) => (
              <section key={month.key} aria-label={month.label}>
                <h2 className="font-heading text-[22px] font-semibold leading-[1.2] tracking-tight text-text">{month.label}</h2>
                <ul className="mt-3 space-y-1.5">
                  {month.days.map((d) => (
                    <li key={d.day} className={`flex items-baseline justify-between gap-4 rounded-[6px] px-2 py-1 text-[16px] ${d.counted ? "bg-primary/10" : ""}`}>
                      <span className="text-text">{d.words}</span>
                      <span className="flex items-baseline gap-3">
                        <span className={d.absent ? "font-semibold text-text" : "text-muted"}>{d.status}</span>
                        {d.counted ? (
                          <span className="rounded-[6px] border border-primary px-2 text-[14px] font-semibold leading-[1.5] text-primary">{COPY.counted}</span>
                        ) : null}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
