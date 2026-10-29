import Link from "next/link";
import { notFound } from "next/navigation";
import { noticesCopy, sentInWords } from "@/lib/notices/compose";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import { dayInWords } from "@/lib/school/dates";
import { isUuid } from "@/lib/school/sessions";
import { staffForPage } from "@/lib/school/staff-actor";
import { readSchoolSettings } from "@/lib/settings/read";
import { termsFor } from "@/lib/terms";
import { readNotice } from "../read";
import WithdrawNotice from "./WithdrawNotice";

export const metadata = { title: "Notice — Rahat" };

/**
 * One notice, for the person who sent it (and the school's admin, who reads
 * every notice of the school): its words, whom it went to and when, its
 * deadline, how urgent it is, and how it is going ("Sent to 34 families. 2 of
 * them have no parent on Rahat yet. 30 of 34 done."). Never who has read it.
 *
 * Its sender may withdraw it, or withdraw it and write it again ("Withdraw
 * and correct", Q4): a notice is never edited. A withdrawn notice says so,
 * with the day. Just after sending, the page says how many it was sent to
 * (?sent=).
 *
 * Anyone else is shown "This page doesn't exist": the table's own rule hides
 * the notice from them, so Rahat cannot tell whether it exists (#228). The
 * people a notice reached see it on their home page and in their bell. The
 * school is the one in the address (#34).
 */
export default async function NoticePage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string; noticeId: string }>;
  searchParams: Promise<{ sent?: string | string[] }>;
}) {
  const { school, noticeId } = await params;
  const { sent } = await searchParams;
  const actor = await staffForPage(school);
  if (!actor) notFound();
  const {
    data: { user },
  } = await actor.supabase.auth.getUser();
  const n = isUuid(noticeId) && user ? await readNotice(actor, noticeId, user.id) : null;
  if (!n) notFound();

  const copy = noticesCopy(termsFor(await readSchoolSettings(actor.supabase, actor.schoolId)));
  const when = sentInWords(n.sentAt);
  const due = n.dueOn ? (dayInWords(n.dueOn) ?? n.dueOn) : null;
  const withdrawnDay = n.withdrawnAt ? sentInWords(n.withdrawnAt).replace(/ at .*$/, "") : null;
  const justSent = typeof sent === "string" && /^\d+$/.test(sent) && !n.withdrawnAt;

  return (
    <section className={`${PAGE_GUTTER} py-12 md:py-16`}>
      <Link
        href={`/${school}/notices`}
        className="text-[15px] text-muted hover:text-text underline underline-offset-4 decoration-muted/40"
      >
        {copy.form.back}
      </Link>

      {justSent ? (
        <p role="status" className="mt-6 max-w-[44rem] rounded-md border border-border bg-surface px-5 py-4 text-[18px] text-text">
          {copy.page.justSent(n.recipients, n.toParents)}
          {n.toParents && n.noSignIn > 0 ? ` ${copy.page.offRahat(n.noSignIn)}` : ""}
        </p>
      ) : null}

      <h1 className="mt-6 font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight">{n.title}</h1>
      <div className="mt-3 space-y-1 text-[15px] leading-[1.5] text-muted">
        <p>
          {copy.page.to(n.audienceLabel)} · {n.mine ? copy.page.sentByYou(when) : copy.page.sentBy(n.senderName, when)}
        </p>
        {due ? <p>{n.leadDays ? copy.page.dueWithLead(due, n.leadDays) : copy.page.due(due)}</p> : null}
      </div>

      {withdrawnDay ? (
        <p className="mt-6 max-w-[44rem] rounded-md border border-edge bg-bg px-5 py-4 text-[18px] font-medium text-text">
          {n.mine ? copy.page.withdrawnByYou(withdrawnDay) : copy.page.withdrawn(n.senderName, withdrawnDay)}
        </p>
      ) : null}

      <div className="mt-10 grid grid-cols-1 gap-x-16 gap-y-10 xl:grid-cols-[minmax(0,1fr)_minmax(320px,400px)]">
        <div className="min-w-0">
          {n.body ? (
            <p className={`whitespace-pre-line text-[18px] leading-[1.6] text-text ${PROSE}`}>{n.body}</p>
          ) : (
            <p className="text-[18px] text-muted">{copy.page.noText}</p>
          )}
        </div>

        <aside aria-labelledby="report" className="min-w-0 space-y-6">
          <div className="rounded-md border border-border bg-surface p-5 sm:p-6 space-y-3">
            <h2 id="report" className="font-heading font-semibold text-text text-[22px] leading-[1.25]">
              {copy.page.report}
            </h2>
            <p className="text-[15px] font-medium">
              {n.level === "urgent" ? (
                <span className="inline-flex items-center gap-1.5 font-semibold text-error">
                  <span aria-hidden="true" className="size-2 rounded-full bg-error" />
                  {copy.levels.urgent}
                </span>
              ) : (
                <span className="text-text">{copy.levels[n.level]}</span>
              )}
            </p>
            <p className="text-[18px] leading-[1.5] text-text">{copy.page.sentTo(n.recipients, n.toParents)}</p>
            {n.toParents && n.noSignIn > 0 ? <p className="text-[15px] leading-[1.5] text-muted">{copy.page.offRahat(n.noSignIn)}</p> : null}
            {n.dueOn ? <p className="text-[18px] leading-[1.5] text-text">{copy.page.done(n.done, n.recipients)}</p> : null}
            <p className="text-[15px] leading-[1.5] text-muted">{copy.page.noReadState}</p>
          </div>
          {n.mine && !n.withdrawnAt ? <WithdrawNotice school={school} noticeId={n.id} copy={copy.page} /> : null}
        </aside>
      </div>
    </section>
  );
}
