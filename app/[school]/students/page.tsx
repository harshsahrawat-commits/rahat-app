import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { currentSchoolId } from "@/lib/supabase/access";
import { fetchRegisterRows } from "@/lib/register";
import UnconfirmedChip from "@/components/app/UnconfirmedChip";

export const metadata = { title: "Students — Rahat" };

/**
 * The school-wide register (parent program P1.6): every student the school
 * knows, including ones the self-verifying pipeline committed before any
 * class placement exists — the roster pages can't show a class-less student,
 * this page can. Reads are school-wide for staff (ADR 0011); each row carries
 * the show-with-mark chip until a person verifies the record (invariant 7a).
 */
export default async function StudentsPage({
  params,
}: {
  params: Promise<{ school: string }>;
}) {
  const { school } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) notFound();

  const schoolId = await currentSchoolId();
  if (!schoolId) notFound();

  // Paged read (`lib/register.ts`): the count line below is rendered from this
  // array, so it must be the WHOLE register — an unpaged select truncates at
  // PostgREST's row cap without saying so, and the count then lies.
  const students = await fetchRegisterRows(supabase, schoolId);

  return (
    <section className="px-6 md:px-10 py-12 md:py-16">
      <div className="max-w-[820px] mx-auto">
        <h1 className="font-heading font-semibold text-text text-[28px] md:text-[36px] leading-[1.15] tracking-tight">
          Students
        </h1>
        <p className="mt-2 text-muted text-[17px]">
          {students.length === 0
            ? "No students on the register yet."
            : students.length === 1
              ? "1 student on the register."
              : `${students.length} students on the register.`}
        </p>

        {students.length > 0 ? (
          <ul className="mt-8 divide-y divide-border border border-border rounded-md overflow-hidden">
            {students.map((s) => (
              <li key={s.id} className="bg-bg">
                <Link
                  href={`/${school}/students/${s.id}`}
                  className="grid grid-cols-[1fr_auto] gap-3 items-center px-4 py-3 focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-[-2px]"
                  aria-label={`Open ${s.full_name}'s record`}
                >
                  <span className="flex flex-col min-w-0">
                    <span className="flex items-center gap-2 min-w-0">
                      <span className="text-text text-[16px] truncate hover:underline underline-offset-4 decoration-muted">
                        {s.full_name}
                      </span>
                      {s.verified_at === null ? <UnconfirmedChip /> : null}
                    </span>
                    <span className="text-muted text-[12px] tabular-nums">
                      {s.admission_no ? `Adm ${s.admission_no} · ` : ""}
                      {s.division}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-8 text-text text-[16px]">
            Photograph identity forms on the documents page, or add students
            from a class roster — they all land here.
          </p>
        )}
      </div>
    </section>
  );
}
