import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { currentSchoolId } from "@/lib/supabase/access";
import { readData } from "@/lib/supabase/read-guard";
import UnconfirmedChip from "@/components/app/UnconfirmedChip";
import { fieldLabel } from "../../tasks/task-copy";

export const metadata = { title: "Student — Rahat" };

/**
 * The school-level student record (parent program P1.6) — the golden record a
 * committed identity form becomes, viewable even before any class placement
 * exists (the class-scoped profile needs an enrollment; this page doesn't).
 * Every fact carries its confirm-state: the record chip until a person
 * verifies the student, and per-field marks driven by the claims layer where
 * the pipeline wrote them. Values a person confirmed show who and when —
 * everything else says so honestly (invariant 7a).
 */
export default async function StudentRecordPage({
  params,
}: {
  params: Promise<{ school: string; studentId: string }>;
}) {
  const { school, studentId } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) notFound();

  const schoolId = await currentSchoolId();
  if (!schoolId) notFound();

  const student = readData(
    await supabase
      .from("students")
      .select(
        "id, full_name, admission_no, date_of_birth, father_name, mother_name, division, source, verified_at, archived_at",
      )
      .eq("id", studentId)
      .eq("school_id", schoolId)
      .maybeSingle(),
  );
  if (!student) notFound();

  const claims =
    readData(
      await supabase
        .from("student_claims")
        .select("field, value, status, source, created_at")
        .eq("school_id", schoolId)
        .eq("student_id", studentId)
        .order("created_at", { ascending: true }),
    ) ?? [];

  // Latest live claim per field (superseded ones are history, not display).
  const liveClaims = new Map<string, { value: string; status: string }>();
  for (const c of claims) {
    if (c.status === "superseded") continue;
    liveClaims.set(c.field, { value: c.value, status: c.status });
  }

  const identityRows: { field: string; value: string | null }[] = [
    { field: "admission_no", value: student.admission_no },
    { field: "date_of_birth", value: student.date_of_birth },
    { field: "father_name", value: student.father_name },
    { field: "mother_name", value: student.mother_name },
  ];
  // Claims-only facts (the parent mobiles live in the claims layer, not on
  // the students row) — shown from their latest live claim.
  for (const field of ["father_mobile", "mother_mobile"]) {
    const claim = liveClaims.get(field);
    if (claim) identityRows.push({ field, value: claim.value });
  }

  function fieldMark(field: string): "confirmed" | "unconfirmed" | null {
    const claim = liveClaims.get(field);
    if (!claim) return null; // no claims layer for this fact (manual entry)
    return claim.status === "confirmed" ? "confirmed" : "unconfirmed";
  }

  return (
    <section className="px-6 md:px-10 py-12 md:py-16">
      <div className="max-w-[820px] mx-auto">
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
          {student.verified_at === null ? <UnconfirmedChip /> : null}
          {student.archived_at ? (
            <span className="text-muted text-[13px]">archived</span>
          ) : null}
        </div>
        <p className="mt-1 text-muted text-[15px]">
          {student.division}
          {student.source === "document" ? " · from a photographed form" : ""}
        </p>

        <dl className="mt-8 grid gap-x-8 gap-y-4 sm:grid-cols-2">
          {identityRows.map(({ field, value }) => (
            <div key={field}>
              <dt className="text-muted text-[13px]">{fieldLabel(field)}</dt>
              <dd className="mt-0.5 flex items-center gap-2 text-text text-[16px]">
                <span className={field === "admission_no" ? "tabular-nums" : undefined}>
                  {value ?? "—"}
                </span>
                {value !== null && fieldMark(field) === "unconfirmed" ? (
                  <UnconfirmedChip />
                ) : null}
                {value !== null && fieldMark(field) === "confirmed" ? (
                  <span className="text-muted text-[12px]">confirmed</span>
                ) : null}
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
