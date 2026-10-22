import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { PublicPage } from "@/lib/admissions/application";
import { readReference } from "@/lib/admissions/access-code";
import { formsRobotCheckSiteKey } from "@/lib/robot-check";
import { SLUG_PATTERN } from "@/lib/school/reserved-slugs";
import { settingsFromRows } from "@/lib/settings/registry";
import { createAdminClient } from "@/lib/supabase/admin";
import { DEFAULT_TERMS, termsFor } from "@/lib/terms";
import { applyCopy } from "../copy";
import { statusCopy } from "./copy";
import StatusCheck from "./StatusCheck";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Check your application — Rahat",
  robots: { index: false, follow: false },
};

/**
 * An application's own page (docs/admissions.md, step 18), at
 * app.userahat.com/apply/<school>/status, reached from the QR page, the
 * lists and the confirmation after sending the form. No sign-in: the
 * reference and the private code open it, typed here and sent in a request
 * body; a reference in the address (?reference=, from the confirmation) only
 * fills the box, since references are public on the lists. The page itself
 * reads only the school's name and words, through admission_public_page.
 */
export default async function StatusPage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string }>;
  searchParams: Promise<{ reference?: string | string[] }>;
}) {
  const { school } = await params;
  const asked = await searchParams;
  if (!SLUG_PATTERN.test(school) || school.length > 63) notFound();

  let page: PublicPage | null;
  try {
    const { data, error } = await createAdminClient().rpc("admission_public_page", { p_slug: school });
    if (error) throw error;
    page = data as unknown as PublicPage | null;
  } catch (err) {
    console.error("[apply/status] Couldn't read the school:", err);
    const words = applyCopy(DEFAULT_TERMS).unavailable;
    return (
      <main className="min-h-[100dvh] px-4 py-16 sm:px-6">
        <div className="mx-auto flex w-full max-w-[640px] flex-col gap-3">
          <h1 className="font-heading font-semibold text-text text-[32px] leading-[1.2] tracking-tight">{words.title}</h1>
          <p className="text-[18px] leading-[1.55] text-muted">{words.body}</p>
        </div>
      </main>
    );
  }
  if (!page) notFound();

  const terms = termsFor(settingsFromRows(page.settings));
  const copy = statusCopy(terms);
  const reference = typeof asked.reference === "string" ? (readReference(asked.reference) ?? "") : "";

  return (
    <main className="min-h-[100dvh] px-4 py-10 sm:px-6 sm:py-14">
      {/* One question at a time, like the form: a narrow column reads best on a phone and a laptop alike. */}
      <div className="mx-auto w-full max-w-[640px]">
        <p className="text-[15px] font-medium uppercase tracking-[0.08em] text-muted">{page.school.name}</p>
        <h1 className="mt-2 font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight">{copy.title}</h1>
        <p className="mt-3 text-[18px] leading-[1.55] text-muted">{copy.intro}</p>
        <Link href={`/apply/${page.school.slug}`} className="mt-3 inline-block text-[15px] text-muted underline underline-offset-4 decoration-muted/40 hover:text-text">
          {copy.back}
        </Link>
        <StatusCheck slug={page.school.slug} initialReference={reference} terms={terms} robotCheckSiteKey={formsRobotCheckSiteKey()} />
      </div>
    </main>
  );
}
