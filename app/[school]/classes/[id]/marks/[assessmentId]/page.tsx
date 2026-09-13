import Link from "next/link";
import { notFound } from "next/navigation";
import MarksEntryClient from "./MarksEntryClient";
import ExportMarksButton from "./ExportMarksButton";
import { createClient } from "@/lib/supabase/server";
import { readData } from "@/lib/supabase/read-guard";
import { canAccessClass, currentSchoolId } from "@/lib/supabase/access";
import { formatDate } from "@/lib/dates";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string; assessmentId: string }>;
}) {
  const { id } = await params;
  if (!(await canAccessClass(id))) {
    return { title: "Page not found — Rahat" };
  }
  return { title: "Marks entry — Rahat" };
}

export default async function MarksEntryPage({
  params,
}: {
  params: Promise<{ school: string; id: string; assessmentId: string }>;
}) {
  const { school, id, assessmentId } = await params;
  const supabase = await createClient();

  // Defense-in-depth: scope every read by school_id even though RLS
  // already enforces it, matching the student-profile page.
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) notFound();

  const schoolId = await currentSchoolId();
  if (!schoolId) notFound();

  const [assessmentResult, studentsResult, marksResult] = await Promise.all([
    supabase
      .from("assessments")
      .select("id, name, max_marks, conducted_on, archived_at")
      .eq("id", assessmentId)
      .eq("class_id", id)
      .eq("school_id", schoolId)
      .maybeSingle(),
    supabase
      .from("class_roster")
      .select("id, roll_no, full_name, position")
      .eq("class_id", id)
      .eq("school_id", schoolId)
      .is("archived_at", null)
      .order("position", { ascending: true }),
    supabase
      .from("marks")
      .select("student_id, obtained_marks, status")
      .eq("assessment_id", assessmentId)
      .eq("school_id", schoolId),
  ]);

  // A read error throws (→ couldn't-load); a missing/archived assessment 404s.
  const assessment = readData(assessmentResult);
  if (!assessment || assessment.archived_at) {
    notFound();
  }

  // class_roster is a view (all columns nullable); coerce to the honest shape.
  const studentList = (readData(studentsResult) ?? []) as Array<{
    id: string;
    roll_no: string | null;
    full_name: string;
    position: number;
  }>;
  const marksByStudent = new Map(
    (readData(marksResult) ?? []).map((m) => [m.student_id, m]),
  );

  const rows = studentList.map((s) => ({
    student: s,
    mark: marksByStudent.get(s.id) ?? null,
  }));

  return (
    <section className="px-6 md:px-10 py-10 md:py-14">
      <div className="max-w-[1080px] mx-auto">
        <Link
          href={`/${school}/classes/${id}/marks`}
          className="text-muted hover:text-text underline underline-offset-4 decoration-1 decoration-muted/40 hover:decoration-muted text-[14px] inline-flex items-center gap-1 transition-colors duration-150"
        >
          ← All assessments
        </Link>

        <div className="mt-3 flex items-baseline justify-between gap-4 flex-wrap">
          <div className="flex items-baseline gap-3 flex-wrap">
            <h2 className="font-heading font-semibold text-text text-[24px] md:text-[28px] leading-[1.2] tracking-tight">
              {assessment.name}
            </h2>
            <p className="text-muted text-[15px]">
              Out of {assessment.max_marks}
              {assessment.conducted_on ? ` · ${formatDate(assessment.conducted_on)}` : ""}
            </p>
          </div>
          {studentList.length > 0 ? (
            <ExportMarksButton classId={id} assessmentId={assessmentId} />
          ) : null}
        </div>

        {studentList.length === 0 ? (
          <div className="mt-10 bg-surface border border-border rounded-md p-8 text-center">
            <h3 className="font-heading font-semibold text-text text-[18px] md:text-[20px]">
              Add students first.
            </h3>
            <p className="mt-3 text-muted text-[15px] max-w-[440px] mx-auto">
              You'll need a roster before you can enter marks.{" "}
              <Link
                href={`/${school}/classes/${id}`}
                className="text-primary underline underline-offset-4 hover:no-underline"
              >
                Go to roster
              </Link>
              .
            </p>
          </div>
        ) : (
          <div className="mt-8">
            <MarksEntryClient
              classId={id}
              assessmentId={assessmentId}
              maxMarks={assessment.max_marks}
              rows={rows}
            />
          </div>
        )}
      </div>
    </section>
  );
}
