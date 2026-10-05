import Link from "next/link";
import { notFound } from "next/navigation";
import { can } from "@/lib/permissions/check";
import { staffForPage } from "@/lib/school/staff-actor";
import { fetchRegisterRows } from "@/lib/register";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";

export const metadata = { title: "Students — Rahat" };

/**
 * The school-wide register (parent program P1.6): every student the school
 * knows, including ones not yet placed in a Section ("Not placed in a
 * Section", step 5a). Reads are school-wide for staff (ADR 0011).
 *
 * Two things are deliberately not shown on a row. The hidden primary/secondary
 * split is an internal access rule, and in many schools "Division" means
 * Section (issue #84; docs/school-architecture.md part 14). And the record's
 * "unconfirmed" tag stays off until a parent's confirmation can clear it: today
 * nothing sets students.verified_at, so it would sit on every child for good
 * (issue #106; it returns with #112).
 *
 * The school is the one in the address, never the person's first staff
 * record: someone on the staff of two schools sees each school's own
 * children under its own address (#209).
 *
 * Whoever holds "admit children" (pupils.admit; the office by default) has
 * an "Admit a child" button here (docs/admissions.md, step 1).
 */
export default async function StudentsPage({
  params,
}: {
  params: Promise<{ school: string }>;
}) {
  const { school } = await params;
  const actor = await staffForPage(school);
  if (!actor) notFound();
  const { supabase, schoolId } = actor;

  // Paged read (`lib/register.ts`): the count line below is rendered from this
  // array, so it must be the WHOLE register — an unpaged select truncates at
  // PostgREST's row cap without saying so, and the count then lies.
  const students = await fetchRegisterRows(supabase, schoolId);
  const admits = can(actor, "pupils.admit");

  return (
    <section className={`${PAGE_GUTTER} py-12 md:py-16`}>
      <div>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h1 className="font-heading font-semibold text-text text-[28px] md:text-[36px] leading-[1.15] tracking-tight">
            Students
          </h1>
          {admits ? (
            <Link
              href={`/${school}/students/admit`}
              className="inline-flex items-center justify-center bg-primary text-on-primary font-medium rounded-md transition-colors duration-150 hover:bg-primary-hover min-h-[44px] px-5 py-2.5 text-[16px] focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2"
            >
              Admit a child
            </Link>
          ) : null}
        </div>
        <p className="mt-2 text-muted text-[17px]">
          {students.length === 0
            ? "No students on the register yet."
            : students.length === 1
              ? "1 student on the register."
              : `${students.length} students on the register.`}
        </p>

        {students.length > 0 ? (
          // The whole width (owner's rule; issue #94): the list runs in two
          // columns on a laptop and three on a large monitor, reading across.
          <ul className="mt-8 grid gap-2 lg:grid-cols-2 2xl:grid-cols-3">
            {students.map((s) => (
              <li key={s.id} className="bg-bg border border-border rounded-md">
                <Link
                  href={`/${school}/students/${s.id}`}
                  className="flex flex-col justify-center min-h-[56px] min-w-0 px-4 py-3 rounded-md focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-[-2px]"
                  aria-label={`Open ${s.full_name}'s record`}
                >
                  <span className="text-text text-[16px] truncate hover:underline underline-offset-4 decoration-muted">
                    {s.full_name}
                  </span>
                  {s.admission_no ? (
                    <span className="text-muted text-[13px] tabular-nums">Adm {s.admission_no}</span>
                  ) : null}
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className={`mt-8 text-text text-[16px] ${PROSE}`}>
            No children are on the register yet.
          </p>
        )}
      </div>
    </section>
  );
}
