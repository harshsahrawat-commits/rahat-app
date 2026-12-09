import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { PublicPage } from "@/lib/admissions/application";
import { istToday } from "@/lib/dates";
import { formsRobotCheckSiteKey } from "@/lib/robot-check";
import { SLUG_PATTERN } from "@/lib/school/reserved-slugs";
import { settingsFromRows } from "@/lib/settings/registry";
import { createAdminClient } from "@/lib/supabase/admin";
import { DEFAULT_TERMS, termsFor } from "@/lib/terms";
import ApplyForm from "./ApplyForm";
import { applyCopy } from "./copy";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Apply for admission — Rahat",
  robots: { index: false, follow: false },
};

/**
 * A school's public admission form (docs/admissions.md, step 3): what the
 * school's QR code opens, app.userahat.com/apply/<school>. No sign-in. The
 * parent picks the Class, and the school's admissions settings decide whether
 * that opens the admission form or the waiting list; both take the same
 * details.
 *
 * The page reads only what admission_public_page gives (the school's name and
 * words, the sessions, each offered Class with the form it opens and its age
 * rule, never a seat count) through the service role, which may run that one
 * function and touch no table. Made for phones first, like the website
 * (docs/marketing-website.md), and usable on a laptop.
 */
export default async function ApplyPage({ params }: { params: Promise<{ school: string }> }) {
  const { school } = await params;
  if (!SLUG_PATTERN.test(school) || school.length > 63) notFound();

  let page: PublicPage | null;
  try {
    const { data, error } = await createAdminClient().rpc("admission_public_page", { p_slug: school });
    if (error) throw error;
    page = data as unknown as PublicPage | null;
  } catch (err) {
    console.error("[apply] Couldn't read the school's form:", err);
    const words = applyCopy(DEFAULT_TERMS).unavailable;
    return <Message title={words.title} body={words.body} />;
  }
  if (!page) notFound();

  const terms = termsFor(settingsFromRows(page.settings));
  const copy = applyCopy(terms);
  const t = istToday();
  const today = `${t.year}-${String(t.month).padStart(2, "0")}-${String(t.day).padStart(2, "0")}`;

  return (
    <main className="min-h-[100dvh] px-4 py-10 sm:px-6 sm:py-14">
      <div className="mx-auto w-full max-w-[640px]">
        <p className="text-[15px] font-medium uppercase tracking-[0.08em] text-muted">{page.school.name}</p>
        <h1 className="mt-2 font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight">
          {copy.title}
        </h1>
        <p className="mt-3 text-[15px] text-muted">
          {copy.appliedAlready}{" "}
          <a href={`/apply/${page.school.slug}/status`} className="underline underline-offset-4 decoration-muted/40 hover:text-text">
            {copy.checkApplication}
          </a>
        </p>
        {page.sessions.length === 0 ? (
          <div className="mt-6 flex flex-col gap-2">
            <p className="text-[18px] font-medium text-text">{copy.noSessions.title}</p>
            <p className="text-[18px] leading-[1.55] text-muted">{copy.noSessions.body}</p>
          </div>
        ) : (
          <ApplyForm page={page} terms={terms} today={today} robotCheckSiteKey={formsRobotCheckSiteKey()} />
        )}
        <p className="mt-12 text-[15px] text-muted">{copy.poweredBy}</p>
      </div>
    </main>
  );
}

function Message({ title, body }: { title: string; body: string }) {
  return (
    <main className="min-h-[100dvh] px-4 py-16 sm:px-6">
      <div className="mx-auto w-full max-w-[640px] flex flex-col gap-3">
        <h1 className="font-heading font-semibold text-text text-[32px] leading-[1.2] tracking-tight">{title}</h1>
        <p className="text-[18px] leading-[1.55] text-muted">{body}</p>
      </div>
    </main>
  );
}
