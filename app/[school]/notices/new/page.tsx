import Link from "next/link";
import { notFound } from "next/navigation";
import RefusalView from "@/components/app/RefusalView";
import { todayInIndia } from "@/lib/attendance/register";
import { jevKey } from "@/lib/jev/system-one";
import { noticesCopy } from "@/lib/notices/compose";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import { refusalWords } from "@/lib/school/refusal";
import { isUuid } from "@/lib/school/sessions";
import { signedInAs } from "@/lib/school/signed-in-as";
import { staffForPage } from "@/lib/school/staff-actor";
import { readSchoolSettings } from "@/lib/settings/read";
import { readData } from "@/lib/supabase/read-guard";
import { termsFor } from "@/lib/terms";
import { readAudienceKinds, readNotice } from "../read";
import NoticeForm, { type NoticeDraft } from "./NoticeForm";

export const metadata = { title: "Write a notice — Rahat" };

/**
 * "Write a notice" (docs/build-plan.md, decision 6; the owner's answers of 29
 * October 2026): who it is for, chosen from the groups Rahat records that the
 * person may write to, with how many it reaches today; a title and the text;
 * an optional deadline, with "About how many days does this take?" once
 * there is one; and Urgent. A notice is never edited after it is sent: "Withdraw
 * and correct" on a notice's page withdraws it and opens this form filled in
 * again (?from=<the withdrawn notice>).
 *
 * For whoever may write a notice to anyone; everyone else is told who the
 * page is for (#228). The school is the one in the address (#34).
 */
export default async function WriteNoticePage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string }>;
  searchParams: Promise<{ from?: string | string[] }>;
}) {
  const { school } = await params;
  const { from } = await searchParams;
  const actor = await staffForPage(school);
  if (!actor) notFound();

  const {
    data: { user },
  } = await actor.supabase.auth.getUser();
  const [kinds, settings] = await Promise.all([readAudienceKinds(actor), readSchoolSettings(actor.supabase, actor.schoolId)]);
  if (kinds.length === 0) {
    const who = user ? await signedInAs(actor.supabase, user.id, actor.schoolId) : ({ as: "unknown" } as const);
    return <RefusalView words={refusalWords({ why: "notice_senders_only" }, who)} />;
  }

  const terms = termsFor(settings);
  const copy = noticesCopy(terms);
  const today = todayInIndia();
  const draft = typeof from === "string" && isUuid(from) && user ? await correcting(actor, from, user.id, today) : null;

  return (
    <section className={`${PAGE_GUTTER} py-12 md:py-16`}>
      <Link
        href={`/${school}/notices`}
        className="text-[15px] text-muted hover:text-text underline underline-offset-4 decoration-muted/40"
      >
        {copy.form.back}
      </Link>
      <h1 className="mt-4 font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight">{copy.form.title}</h1>
      <p className={`mt-3 text-muted text-[18px] leading-[1.55] ${PROSE}`}>{draft ? copy.form.correcting : copy.form.intro}</p>
      <NoticeForm
        school={school}
        schoolId={actor.schoolId}
        kinds={kinds}
        terms={terms}
        today={today}
        draft={draft}
        rahatReads={jevKey() !== null}
      />
    </section>
  );
}

/**
 * The form filled in from a notice the person withdrew, to be corrected and
 * sent again: its audience when it is still one they may write to, its words,
 * and its deadline unless that has passed. Anything else is left empty.
 */
async function correcting(actor: NonNullable<Awaited<ReturnType<typeof staffForPage>>>, id: string, userId: string, today: string): Promise<NoticeDraft | null> {
  const n = await readNotice(actor, id, userId);
  if (!n || !n.mine || !n.withdrawnAt) return null;
  let child: NoticeDraft["child"] = null;
  if (n.audience === "child" && n.targets[0]) {
    const row = readData(
      await actor.supabase.from("students").select("id, full_name").eq("school_id", actor.schoolId).eq("id", n.targets[0]).maybeSingle(),
    );
    child = row ? { id: row.id, name: row.full_name } : null;
  }
  const due = n.dueOn && n.dueOn >= today ? n.dueOn : "";
  return {
    audience: n.audience,
    targets: n.targets,
    child,
    title: n.title,
    body: n.body,
    dueOn: due,
    leadDays: due && n.leadDays ? String(n.leadDays) : "",
    urgent: n.urgent,
    asksReply: n.asksReply,
  };
}
