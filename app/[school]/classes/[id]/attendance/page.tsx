import { notFound } from "next/navigation";
import AttendanceClient from "./AttendanceClient";
import { createClient } from "@/lib/supabase/server";
import { readData } from "@/lib/supabase/read-guard";
import { canAccessClass, currentSchoolId } from "@/lib/supabase/access";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!(await canAccessClass(id))) {
    return { title: "Page not found — Rahat" };
  }
  return { title: "Attendance — Rahat" };
}

function todayInIndia(): string {
  // Render attendance dates in IST (Asia/Kolkata) — teachers in Mumbai don't
  // expect to see "yesterday" if their server clock is in UTC at 7pm.
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  return fmt.format(new Date());
}

export default async function AttendancePage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string; id: string }>;
  searchParams: Promise<{ day?: string }>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  const day = (sp.day ?? "").match(/^\d{4}-\d{2}-\d{2}$/)
    ? (sp.day as string)
    : todayInIndia();

  const supabase = await createClient();

  // Defense-in-depth: scope every read by school_id even though RLS
  // already enforces it, matching the student-profile page.
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) notFound();

  const schoolId = await currentSchoolId();
  if (!schoolId) notFound();

  const [studentsResult, attendanceResult] = await Promise.all([
    supabase
      .from("class_roster")
      .select("id, roll_no, full_name, position")
      .eq("class_id", id)
      .eq("school_id", schoolId)
      .is("archived_at", null)
      .order("position", { ascending: true }),
    supabase
      .from("attendance")
      .select("student_id, status, notes")
      .eq("class_id", id)
      .eq("school_id", schoolId)
      .eq("day", day),
  ]);

  // A read error throws (→ couldn't-load) instead of showing an empty roster.
  // class_roster is a view (all columns nullable); coerce to the honest shape.
  const studentList = (readData(studentsResult) ?? []) as Array<{
    id: string;
    roll_no: string | null;
    full_name: string;
    position: number;
  }>;
  const byStudent = new Map(
    (readData(attendanceResult) ?? []).map((a) => [a.student_id, a]),
  );

  const rows = studentList.map((s) => ({
    student: s,
    status: (byStudent.get(s.id)?.status ?? null) as
      | "present"
      | "absent"
      | "approved_leave"
      | "medical_leave"
      | null,
  }));

  return (
    <section className="px-6 md:px-10 py-10 md:py-14">
      <div className="max-w-[1080px] mx-auto">
        <div>
          <h2 className="font-heading font-semibold text-text text-[22px] md:text-[24px] leading-[1.2] tracking-tight">
            Attendance
          </h2>
          <p className="mt-2 text-muted text-[15px]">
            Tap each student to mark them. Saves as you go.
          </p>
        </div>

        {studentList.length === 0 ? (
          <div className="mt-8 bg-surface border border-border rounded-md p-8 text-center">
            <h3 className="font-heading font-semibold text-text text-[18px]">
              Add students first.
            </h3>
            <p className="mt-3 text-muted text-[15px]">
              Build your roster before you start marking attendance.
            </p>
          </div>
        ) : (
          <div className="mt-6">
            {/* key={day} forces a fresh client component on each date change
                so per-row useState in AttendanceRow doesn't carry yesterday's
                marks into today's view. */}
            <AttendanceClient key={day} classId={id} day={day} rows={rows} />
          </div>
        )}
      </div>
    </section>
  );
}
