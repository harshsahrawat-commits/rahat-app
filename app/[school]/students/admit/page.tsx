import Link from "next/link";
import { notFound } from "next/navigation";
import RefusalView from "@/components/app/RefusalView";
import { readAdmitContext } from "@/lib/admissions/read";
import { todayInIndia } from "@/lib/attendance/register";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import { can } from "@/lib/permissions/check";
import { refusalWords } from "@/lib/school/refusal";
import { signedInAs } from "@/lib/school/signed-in-as";
import { staffForPage } from "@/lib/school/staff-actor";
import { readSchoolSettings } from "@/lib/settings/read";
import { termsFor } from "@/lib/terms";
import AdmitForm from "./AdmitForm";
import { admitCopy } from "./copy";

export const metadata = { title: "Admit a child — Rahat" };

/**
 * The office admits a child without an application (docs/admissions.md,
 * step 1): a child allotted a seat by the Directorate of Education, a
 * walk-in, or a child already at the school. The same engine later accepts
 * applications from the school's QR form.
 *
 * Only whoever holds "admit children" (pupils.admit; the Office kind by
 * default, and anyone the admin gives it to); every other member of staff is
 * told who the page is for (#228). The school is the one in the address (#34).
 */
export default async function AdmitPage({ params }: { params: Promise<{ school: string }> }) {
  const { school } = await params;
  const actor = await staffForPage(school);
  if (!actor) notFound();

  if (!can(actor, "pupils.admit")) {
    const {
      data: { user },
    } = await actor.supabase.auth.getUser();
    const who = user ? await signedInAs(actor.supabase, user.id, actor.schoolId) : ({ as: "unknown" } as const);
    return <RefusalView words={refusalWords({ why: "admitters_only" }, who)} />;
  }

  const [settings, context] = await Promise.all([readSchoolSettings(actor.supabase, actor.schoolId), readAdmitContext(actor)]);
  const terms = termsFor(settings);
  const copy = admitCopy(terms);

  return (
    <section className={`${PAGE_GUTTER} py-12 md:py-16`}>
      <Link
        href={`/${school}/students`}
        className="text-[15px] text-muted hover:text-text underline underline-offset-4 decoration-muted/40"
      >
        {copy.back}
      </Link>
      <h1 className="mt-4 font-heading font-semibold text-text text-[28px] md:text-[36px] leading-[1.15] tracking-tight">
        {copy.title}
      </h1>
      <p className={`mt-3 text-muted text-[16px] leading-[1.55] ${PROSE}`}>{copy.intro}</p>
      <AdmitForm school={school} terms={terms} context={context} today={todayInIndia()} />
    </section>
  );
}
