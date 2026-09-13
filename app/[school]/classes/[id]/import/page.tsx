import Link from "next/link";
import { notFound } from "next/navigation";
import ImportRosterClient from "./ImportRosterClient";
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
  return { title: "Import roster — Rahat" };
}

export default async function ImportRosterPage({
  params,
}: {
  params: Promise<{ school: string; id: string }>;
}) {
  const { school, id } = await params;
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) notFound();

  const schoolId = await currentSchoolId();
  if (!schoolId) notFound();

  const classRow = readData(
    await supabase
      .from("classes")
      .select("id, name, subject")
      .eq("id", id)
      .eq("school_id", schoolId)
      .maybeSingle(),
  );

  if (!classRow) notFound();

  return (
    <section className="px-6 md:px-10 py-12 md:py-16">
      <div className="max-w-[820px] mx-auto">
        <Link
          href={`/${school}/classes/${id}`}
          className="text-muted hover:text-text underline underline-offset-4 decoration-1 decoration-muted/40 hover:decoration-muted text-[14px] inline-flex items-center gap-1 transition-colors duration-150"
        >
          ← Back to {classRow.name}
        </Link>

        <h1 className="mt-4 font-heading font-semibold text-text text-[28px] md:text-[36px] leading-[1.15] tracking-tight">
          Import roster.
        </h1>
        <p className="mt-3 text-muted text-[17px] md:text-[18px] leading-[1.55]">
          Paste your class list in any format. Printed sheet, Excel paste,
          Word doc, WhatsApp forward. Rahat will structure it. You review
          before anything is saved.
        </p>

        <div className="mt-10">
          <ImportRosterClient classId={id} />
        </div>
      </div>
    </section>
  );
}
