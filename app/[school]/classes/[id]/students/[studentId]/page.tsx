import Link from "next/link";
import { notFound } from "next/navigation";
import ArchivedStudentBanner from "@/components/app/ArchivedStudentBanner";
import AttendanceSummarySection from "@/components/app/AttendanceSummarySection";
import DraftParentRemarkSection from "@/components/app/DraftParentRemarkSection";
import PerformanceSection from "@/components/app/PerformanceSection";
import StudentIdentityBlock from "@/components/app/StudentIdentityBlock";
import { createClient } from "@/lib/supabase/server";
import { readData } from "@/lib/supabase/read-guard";
import { canAccessClass, currentSchoolId } from "@/lib/supabase/access";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string; studentId: string }>;
}) {
  const { id } = await params;
  if (!(await canAccessClass(id))) {
    return { title: "Page not found — Rahat" };
  }
  return { title: "Student profile — Rahat" };
}

export default async function StudentProfilePage({
  params,
}: {
  params: Promise<{ school: string; id: string; studentId: string }>;
}) {
  const { school, id, studentId } = await params;
  const supabase = await createClient();

  // Defense-in-depth: scope by school_id and class_id even though RLS
  // already enforces it. Distinguishing "doesn't exist" from "isn't yours"
  // happens here, not at the RLS layer.
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) notFound();

  const schoolId = await currentSchoolId();
  if (!schoolId) notFound();

  // The class layout's ClassChrome hides the class header + tabs on this
  // route (zoom-in surface). Fetch the class name ourselves so the back
  // breadcrumb names where the teacher is returning to. Attendance,
  // assessments, and class-wide marks are fetched in parallel so the
  // Attendance and Performance sections below can render server-side.
  //
  // `allMarks` pulls every mark row this teacher owns; the Performance
  // section filters it down to this class's assessments in JS. At our
  // scale (one teacher, < 1000 mark rows) the over-fetch is negligible
  // and the parallel-fetch saves a round trip vs first-assessments-then-
  // marks-in-them.
  const [
    studentResult,
    classResult,
    attendanceResult,
    assessmentsResult,
    allMarksResult,
  ] = await Promise.all([
    supabase
      .from("class_roster")
      .select(
        "id, full_name, roll_no, admission_no, date_of_birth, father_name, mother_name, archived_at",
      )
      .eq("id", studentId)
      .eq("class_id", id)
      .eq("school_id", schoolId)
      .maybeSingle(),
    supabase
      .from("classes")
      .select("id, name")
      .eq("id", id)
      .eq("school_id", schoolId)
      .maybeSingle(),
    supabase
      .from("attendance")
      .select("day, status, student_id")
      .eq("student_id", studentId)
      .eq("school_id", schoolId),
    supabase
      .from("assessments")
      .select("id, name, conducted_on, created_at, max_marks, archived_at")
      .eq("class_id", id)
      .eq("school_id", schoolId),
    supabase
      .from("marks")
      .select("assessment_id, student_id, obtained_marks, status")
      .eq("school_id", schoolId),
  ]);

  // A read error throws (→ couldn't-load); a missing student/class 404s.
  // class_roster is a view (all columns nullable); an enrolled student's identity
  // columns are present, so coerce to the honest shape the profile renders.
  const student = readData(studentResult) as {
    id: string;
    full_name: string;
    roll_no: string | null;
    admission_no: string | null;
    date_of_birth: string | null;
    father_name: string | null;
    mother_name: string | null;
    archived_at: string | null;
  } | null;
  const classRow = readData(classResult);
  const attendance = readData(attendanceResult);
  const assessments = readData(assessmentsResult);
  const allMarks = readData(allMarksResult);

  if (!student || !classRow) {
    notFound();
  }

  const assessmentList = assessments ?? [];
  const assessmentIds = new Set(assessmentList.map((a) => a.id));
  const classMarks = (allMarks ?? []).filter((m) =>
    assessmentIds.has(m.assessment_id),
  );

  const isArchived = Boolean(student.archived_at);

  return (
    <section className="px-6 md:px-10 py-10 md:py-14">
      <div className="max-w-[1080px] mx-auto">
        <Link
          href={`/${school}/classes/${id}`}
          className="text-muted hover:text-text underline underline-offset-4 decoration-1 decoration-muted/40 hover:decoration-muted text-[14px] inline-flex items-center gap-1 transition-colors duration-150"
        >
          ← {classRow.name}
        </Link>

        {isArchived ? (
          <ArchivedStudentBanner studentId={studentId} />
        ) : null}

        <div className="mt-4">
          <StudentIdentityBlock
            student={student}
            classId={id}
            isArchived={isArchived}
          />
        </div>

        <AttendanceSummarySection
          attendance={attendance ?? []}
          studentId={studentId}
        />

        <PerformanceSection
          assessments={assessmentList}
          classMarks={classMarks}
          studentId={studentId}
          classId={id}
          school={school}
        />

        {isArchived ? null : (
          <DraftParentRemarkSection
            studentId={studentId}
            classId={id}
          />
        )}
      </div>
    </section>
  );
}
