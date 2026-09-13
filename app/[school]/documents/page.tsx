import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { currentSchoolId } from "@/lib/supabase/access";
import CaptureClient from "./CaptureClient";

export const metadata = { title: "Add a document — Rahat" };

export default async function DocumentsPage({
  params,
}: {
  params: Promise<{ school: string }>;
}) {
  await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) notFound();

  const schoolId = await currentSchoolId();
  if (!schoolId) notFound();

  return (
    <section className="px-6 md:px-10 py-12 md:py-16">
      <div className="max-w-[820px] mx-auto">
        <h1 className="font-heading font-semibold text-text text-[28px] md:text-[36px] leading-[1.15] tracking-tight">
          Add a document.
        </h1>
        <p className="mt-3 text-muted text-[17px] md:text-[18px] leading-[1.55]">
          Photograph an admission form, a certificate, a register — any school
          paper. Rahat keeps the original safe, reads the details, and files
          clean identity forms on the register by itself. Anything it isn&apos;t
          sure about goes to the office to check.
        </p>

        <div className="mt-10">
          <CaptureClient />
        </div>
      </div>
    </section>
  );
}
