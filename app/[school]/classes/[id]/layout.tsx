import { notFound } from "next/navigation";
import ClassChrome from "@/components/app/ClassChrome";
import { createClient } from "@/lib/supabase/server";
import { readData } from "@/lib/supabase/read-guard";
import { currentSchoolId } from "@/lib/supabase/access";

export default async function ClassLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createClient();

  // Belt-and-suspenders: fetch the user, scope by school_id. RLS would
  // also catch a cross-tenant read, but distinguishing "doesn't exist"
  // from "isn't yours" via auth happens here, not at the RLS layer.
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) notFound();

  const schoolId = await currentSchoolId();
  if (!schoolId) notFound();

  // A genuine read error throws (→ couldn't-load), distinct from a missing or
  // cross-tenant class (data null, no error) → notFound(). Previously a DB
  // hiccup here masqueraded as a 404 "page not found".
  const classRow = readData(
    await supabase
      .from("classes")
      .select("id, name, section, subject, grade, academic_year, archived_at")
      .eq("id", id)
      .eq("school_id", schoolId)
      .maybeSingle(),
  );

  if (!classRow || classRow.archived_at) {
    notFound();
  }

  return (
    <ClassChrome
      classRow={{
        id: classRow.id,
        name: classRow.name,
        subject: classRow.subject,
        academic_year: classRow.academic_year,
      }}
    >
      {children}
    </ClassChrome>
  );
}
