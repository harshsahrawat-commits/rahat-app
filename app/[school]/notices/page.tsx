import Link from "next/link";
import { notFound } from "next/navigation";
import RefusalView from "@/components/app/RefusalView";
import { todayInIndia } from "@/lib/attendance/register";
import { replyState } from "@/lib/notices/closing";
import { noticesCopy, peopleCount, sentInWords } from "@/lib/notices/compose";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import { dayInWords } from "@/lib/school/dates";
import { refusalWords } from "@/lib/school/refusal";
import { signedInAs } from "@/lib/school/signed-in-as";
import { staffForPage } from "@/lib/school/staff-actor";
import { readSchoolSettings } from "@/lib/settings/read";
import { termsFor } from "@/lib/terms";
import { readNoticesPage, type SentNotice } from "./read";

export const metadata = { title: "Notices — Rahat" };

/**
 * Notices (docs/build-plan.md, decision 6; the owner's answers of 29 October
 * 2026): "Write a notice", and the notices the person sent, each with whom it
 * went to, when, and how it is going ("34 families · 30 done"). Never who has
 * read it: Rahat keeps no read state. Below them, the notices still
 * collecting answers that colleagues who left passed to the person (L7a).
 *
 * For whoever may write a notice to anyone (notice_audiences(), migration
 * 20261029180000), and for whoever still has one they sent or took over once
 * they may write to nobody: without "Write notice" then, and a line says why
 * (#1682). Everyone else is told who the page is for (#228). The notices that
 * reach a person arrive on their home page and in their bell.
 * The school is the one in the address (#34).
 */
export default async function NoticesPage({ params }: { params: Promise<{ school: string }> }) {
  const { school } = await params;
  const actor = await staffForPage(school);
  if (!actor) notFound();

  const [page, settings] = await Promise.all([readNoticesPage(actor), readSchoolSettings(actor.supabase, actor.schoolId)]);
  if (!page) {
    const {
      data: { user },
    } = await actor.supabase.auth.getUser();
    const who = user ? await signedInAs(actor.supabase, user.id, actor.schoolId) : ({ as: "unknown" } as const);
    return <RefusalView words={refusalWords({ why: "notice_senders_only" }, who)} />;
  }

  const copy = noticesCopy(termsFor(settings));
  const { mayWrite, sent, held } = page;

  return (
    <section className={`${PAGE_GUTTER} py-12 md:py-16`}>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight">{copy.title}</h1>
        {mayWrite && (
          <Link
            href={`/${school}/notices/new`}
            className="inline-flex items-center justify-center bg-primary text-on-primary font-medium rounded-md transition-colors duration-150 hover:bg-primary-hover min-h-[44px] px-5 py-2.5 text-[18px] focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2"
          >
            {copy.write}
          </Link>
        )}
      </div>
      <p className={`mt-3 text-muted text-[18px] leading-[1.55] ${PROSE}`}>{mayWrite ? copy.intro : copy.onlyOld}</p>

      {(mayWrite || sent.length > 0) && (
        <section aria-labelledby="sent" className="mt-10">
          <h2 id="sent" className="font-heading font-semibold text-text text-[26px]">
            {copy.sent.heading}
          </h2>
          {sent.length > 0 ? (
            <ul className="mt-5 divide-y divide-border rounded-md border border-border bg-surface">
              {sent.map((n) => (
                <SentRow key={n.id} notice={n} school={school} copy={copy} />
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-text text-[18px] leading-[1.55]">{copy.sent.none}</p>
          )}
        </section>
      )}

      {held.length > 0 && (
        <section aria-labelledby="held" className="mt-10">
          <h2 id="held" className="font-heading font-semibold text-text text-[26px]">
            {copy.held.heading}
          </h2>
          <p className={`mt-2 text-muted text-[18px] leading-[1.55] ${PROSE}`}>{copy.held.intro}</p>
          <ul className="mt-5 divide-y divide-border rounded-md border border-border bg-surface">
            {held.map((n) => (
              <SentRow key={n.id} notice={n} school={school} copy={copy} from={copy.held.from(n.senderName)} />
            ))}
          </ul>
        </section>
      )}
    </section>
  );
}

/** One notice the person sent, or took over from a colleague who left (`from`): its title, whom and when, and how it is going. */
function SentRow({ notice: n, school, copy, from }: { notice: SentNotice; school: string; copy: ReturnType<typeof noticesCopy>; from?: string }) {
  const progress = [peopleCount(n.recipients, n.toParents)];
  if (n.asksReply) {
    const reply = replyState(n, todayInIndia());
    if (reply) progress.push(copy.sent[reply]);
  } else if (n.dueOn && !n.withdrawnAt) progress.push(copy.page.done(n.done, n.recipients).replace(/\.$/, ""));
  return (
    <li>
      <Link
        href={`/${school}/notices/${n.id}`}
        className="flex flex-wrap items-start justify-between gap-x-8 gap-y-2 px-5 py-4 transition-colors duration-150 hover:bg-text/[0.06] focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:-outline-offset-2"
      >
        <div className="min-w-0">
          <p className="font-medium text-text text-[18px] leading-[1.4]">{n.title}</p>
          <p className="mt-1 text-muted text-[15px] leading-[1.5]">
            {from ? `${from} · ` : ""}
            {copy.sent.to(n.audienceLabel)} · {sentInWords(n.sentAt)}
            {n.dueOn ? ` · ${copy.page.due(dayInWords(n.dueOn) ?? n.dueOn)}` : ""}
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1 text-[15px] leading-[1.5]">
          {n.withdrawnAt ? (
            <span className="rounded-md border border-edge px-2 py-0.5 font-medium text-muted">{copy.page.withdrawnTag}</span>
          ) : n.level === "urgent" ? (
            <span className="inline-flex items-center gap-1.5 font-semibold text-error">
              <span aria-hidden="true" className="size-2 rounded-full bg-error" />
              {copy.levels.urgent}
            </span>
          ) : (
            <span className="text-muted">{copy.levels[n.level]}</span>
          )}
          <span className="text-text">{progress.join(" · ")}</span>
        </div>
      </Link>
    </li>
  );
}
