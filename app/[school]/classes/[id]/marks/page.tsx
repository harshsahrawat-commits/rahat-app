import { notFound } from "next/navigation";
import NewAssessmentForm from "./NewAssessmentForm";
import AssessmentRow from "@/components/app/AssessmentRow";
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
  return { title: "Marks — Rahat" };
}

export default async function MarksPage({
  params,
}: {
  params: Promise<{ school: string; id: string }>;
}) {
  const { id } = await params;
  const supabase = await createClient();

  // Defense-in-depth: scope every read by school_id even though RLS
  // already enforces it, matching the student-profile page.
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) notFound();

  const schoolId = await currentSchoolId();
  if (!schoolId) notFound();

  const assessments = readData(
    await supabase
      .from("assessments")
      .select("id, name, max_marks, conducted_on, created_at")
      .eq("class_id", id)
      .eq("school_id", schoolId)
      .is("archived_at", null)
      .order("conducted_on", { ascending: false, nullsFirst: false })
      .order("created_at", { ascending: false }),
  );

  const list = assessments ?? [];

  return (
    <section className="px-6 md:px-10 py-10 md:py-14">
      <div className="max-w-[1080px] mx-auto">
        <div>
          <h2 className="font-heading font-semibold text-text text-[22px] md:text-[24px] leading-[1.2] tracking-tight">
            Assessments
          </h2>
          <p className="mt-2 text-muted text-[15px]">
            {list.length} {list.length === 1 ? "assessment" : "assessments"} in this class.
          </p>
        </div>

        <div className="mt-6">
          <NewAssessmentForm classId={id} />
        </div>

        {list.length > 0 ? (
          <ul className="mt-8 divide-y divide-border border border-border rounded-md overflow-hidden">
            {list.map((a) => (
              <AssessmentRow
                key={a.id}
                assessment={{
                  id: a.id,
                  name: a.name,
                  max_marks: a.max_marks,
                  conducted_on: a.conducted_on,
                }}
                classId={id}
              />
            ))}
          </ul>
        ) : (
          <div className="mt-8 bg-surface border border-border rounded-md p-8 text-center">
            <h3 className="font-heading font-semibold text-text text-[18px] md:text-[20px]">
              No assessments yet.
            </h3>
            <p className="mt-3 text-muted text-[15px] max-w-[440px] mx-auto">
              Add your first assessment above. PT1, half-yearly, whatever your
              school calls it. You can always edit later.
            </p>
          </div>
        )}
      </div>
    </section>
  );
}
