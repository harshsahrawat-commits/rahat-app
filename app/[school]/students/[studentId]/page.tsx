import Link from "next/link";
import { notFound } from "next/navigation";
import { staffForPage } from "@/lib/school/staff-actor";
import { readData } from "@/lib/supabase/read-guard";
import { isUuid } from "@/lib/school/sessions";
import { PAGE_GUTTER } from "@/lib/page-frame";

export const metadata = { title: "Student — Rahat" };

/**
 * The school-level student record: one child's details, viewable before the
 * child holds any place in a Section. View-only.
 *
 * It shows only what the record itself holds. Details read from photographed
 * forms (their confirmed and unconfirmed marks, the parents' mobiles) belonged
 * to the paperwork pipeline, which the owner cut off from Rahat and parked on
 * 2 October 2026 (#210).
 *
 * Not shown: the hidden primary/secondary split, which is an internal access
 * rule, not a fact about the child (issue #84).
 *
 * The school is the one in the address, never the person's first staff
 * record, so a child of another school the person works at is not found here
 * (#209).
 */
const DETAILS: { label: string; key: "admission_no" | "date_of_birth" | "father_name" | "mother_name" }[] = [
  { label: "Admission number", key: "admission_no" },
  { label: "Date of birth", key: "date_of_birth" },
  { label: "Father's name", key: "father_name" },
  { label: "Mother's name", key: "mother_name" },
];

export default async function StudentRecordPage({
  params,
}: {
  params: Promise<{ school: string; studentId: string }>;
}) {
  const { school, studentId } = await params;
  // A mistyped or cut-short address names no child: say so, rather than let
  // the look-up fail and offer a "Try again" that can never work (#202).
  if (!isUuid(studentId)) notFound();
  const actor = await staffForPage(school);
  if (!actor) notFound();
  const { supabase, schoolId } = actor;

  const student = readData(
    await supabase
      .from("students")
      .select("id, full_name, admission_no, date_of_birth, father_name, mother_name, archived_at")
      .eq("id", studentId)
      .eq("school_id", schoolId)
      .maybeSingle(),
  );
  if (!student) notFound();

  return (
    <section className={`${PAGE_GUTTER} py-12 md:py-16`}>
      <div>
        <Link
          href={`/${school}/students`}
          className="text-muted text-[14px] hover:text-text underline underline-offset-4 decoration-muted/40"
        >
          ← Students
        </Link>

        <div className="mt-4 flex items-center gap-3 flex-wrap">
          <h1 className="font-heading font-semibold text-text text-[28px] md:text-[36px] leading-[1.15] tracking-tight">
            {student.full_name}
          </h1>
          {student.archived_at ? (
            <span className="text-muted text-[13px]">archived</span>
          ) : null}
        </div>

        {/* The whole width (owner's rule; issue #94): the details run in
            three columns on a laptop and four on a large monitor. */}
        <dl className="mt-8 grid gap-x-10 gap-y-5 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
          {DETAILS.map(({ label, key }) => (
            <div key={key}>
              <dt className="text-muted text-[13px]">{label}</dt>
              <dd className={`mt-0.5 text-text text-[16px]${key === "admission_no" ? " tabular-nums" : ""}`}>
                {student[key] ?? "—"}
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
