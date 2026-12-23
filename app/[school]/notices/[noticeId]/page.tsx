import Link from "next/link";
import { notFound } from "next/navigation";
import { todayInIndia } from "@/lib/attendance/register";
import { readMyCopy, readNoticeTemplate, STAFF_AUDIENCES, type MyCopy, type NoticeTemplate } from "@/lib/documents/notice-templates";
import { readNoticeFamilyFiles } from "@/lib/documents/signing/family-file-reads";
import { readNoticeConsents } from "@/lib/documents/signing/notice-forms";
import { paperFormsOf, type PaperFamilies, type PaperForms } from "@/lib/documents/signing/paper-forms";
import { readData } from "@/lib/supabase/read-guard";
import { noticesCopy, repliesCloseOn, sentInWords } from "@/lib/notices/compose";
import { CLOSE_WORDS, offersClose, showsTheirReply } from "@/lib/notices/closing";
import { REMINDER_WORDS, remindableCount } from "@/lib/notices/reminder";
import { onRahatCount, WAITING_FAMILIES_WORDS, type WaitingFamily } from "@/lib/notices/waiting-families";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import { NOTICE_REPLY_WORDS, noticeReplyHref, offersReply } from "@/lib/requests/notice-reply";
import { dayInWords } from "@/lib/school/dates";
import { isUuid } from "@/lib/school/sessions";
import { staffForPage } from "@/lib/school/staff-actor";
import { readSchoolSettings } from "@/lib/settings/read";
import { termsFor, type Terms } from "@/lib/terms";
import type { StaffNoticeRow } from "@/lib/notices/staff-items";
import { classesWords } from "../../classes/copy";
import { seesClasses } from "../../classes/read";
import { readSectionLabel } from "../../marks/results";
import { familiesIMayWriteTo, mayWriteAgain, readNotice, readWaitingFamilies } from "../read";
import { staffNotices } from "../received";
import WaitingFamilies from "../WaitingFamilies";
import NoticeConsents from "./NoticeConsents";
import NoticeFamilyFiles from "./NoticeFamilyFiles";
import NoticeCopy from "./NoticeCopy";
import NoticeSubmissions from "./NoticeSubmissions";
import NoticeDone from "./NoticeDone";
import CloseNotice from "./CloseNotice";
import RemindNotice from "./RemindNotice";
import WithdrawNotice from "./WithdrawNotice";

export const metadata = { title: "Notice — Rahat" };
// "Submit" prints a PDF in this page's server action; a cold
// function unpacks Chromium first, so the page keeps Vercel's default of five
// minutes (maxDuration), as the Calendar page states it.
export const maxDuration = 300;

/**
 * One notice, for the person who sent it (and the principal and the school's
 * admin, who read every notice of the school, migration 20261103230000): its
 * words, whom it went to and when, its
 * deadline, how urgent it is, and how it is going ("Sent to 34 families. 2 of
 * them have no parent on Rahat yet. 30 of 34 done."). Never who has read it.
 *
 * A notice that asked one child's parents for a reply shows the reply, with
 * when it came, or that none has come yet and the day replies close, or that
 * they closed without one.
 *
 * Its sender may withdraw it, or withdraw it and write it again ("Withdraw &
 * edit", Q4): a notice is never edited. A withdrawn notice says so,
 * with the day. Just after sending, the page says how many it was sent to
 * (?sent=). Opened from a Section's notices in Classes (?section=), it leads
 * back there rather than to Notices.
 *
 * A member of staff it reached sees it too, from their home page or their
 * bell: its words, from whom, to whom and when, the deadline, and Done (with
 * a deadline) until they press it, then when they did. One with no deadline has
 * nothing to press here: they clear it from their own list.
 * A notice to the parents of the whole school opens for every member of
 * staff, from "What's happening in school", with nothing to press. A
 * withdrawn notice says so, and its text is no longer shown to them.
 *
 * REPLY AND REMINDER (requests, R10; docs/communication.md, decision
 * 19): whoever a notice from another member of staff reached has "Reply to
 * <sender>", a conversation in Messages that nobody else it reached reads
 * (lib/requests/notice-reply.ts). The sender of a notice to staff with a
 * deadline has one "Remind staff (5)", never who
 * (lib/notices/reminder.ts); once pressed, the sender's page says when, and
 * so does the page of each person it reached who has not pressed Done.
 *
 * A FORM TO SIGN (the signing tail's S4c): a notice to parents that carries an
 * issued form shows it, to download, and, where each family signs it, how
 * many have signed and each family's answers with their signed copy
 * (NoticeConsents.tsx).
 *
 * A FILE TO UPLOAD (S6): a notice to parents that asks each family for a
 * file shows its sender and the admin how many have uploaded it and each
 * family's newest upload (NoticeFamilyFiles.tsx).
 *
 * A TEMPLATE TO FILL IN (S5): a notice to staff that carries a template
 * gives each person it reached a link to their own copy and "Submit your
 * copy" in place of Done (NoticeCopy.tsx), and its sender who has submitted,
 * with each PDF (NoticeSubmissions.tsx).
 *
 * A FAMILY'S DEADLINE ITEM (decisions 11 and 19): a notice to parents that
 * asks something by a day names, for its sender, the principal and the
 * admin, the families who haven't done it, by Section
 * (lib/notices/waiting-families.ts), and its sender has one "Remind the 4
 * families who haven't", which reaches those with a parent on Rahat. Once its
 * deadline has passed, its sender has Close (should-have a46;
 * lib/notices/closing.ts): the families still waiting are no longer asked,
 * and the page says who closed it and when, its words and answers kept.
 *
 * Anyone else is shown "This page doesn't exist": the notice's own rules hide
 * it from them, so Rahat cannot tell whether it exists (#228). The school is
 * the one in the address (#34).
 */
export default async function NoticePage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string; noticeId: string }>;
  searchParams: Promise<{ sent?: string | string[]; section?: string | string[] }>;
}) {
  const { school, noticeId } = await params;
  const { sent, section } = await searchParams;
  const actor = await staffForPage(school);
  if (!actor) notFound();
  const {
    data: { user },
  } = await actor.supabase.auth.getUser();
  const [n, received] = isUuid(noticeId) && user ? await Promise.all([readNotice(actor, noticeId, user.id), staffNotices(school)]) : [null, null];
  // The notice as it reached this person, when it did, or when it went to the whole school's parents.
  const reached = received?.find((r) => r.notice_id === noticeId) ?? null;
  if (!n && !reached) notFound();
  // A notice to staff that carries a template: the person's own copy, where it reached them.
  const myCopy = reached?.for_me && user && STAFF_AUDIENCES.has(reached.audience) ? await readMyCopy(actor.supabase, noticeId, user.id) : null;

  const terms = termsFor(await readSchoolSettings(actor.supabase, actor.schoolId));
  const copy = noticesCopy(terms);
  if (!n) return <ReceivedNotice school={school} schoolId={actor.schoolId} row={reached!} copy={copy} terms={terms} myCopy={myCopy} />;
  const when = sentInWords(n.sentAt);
  const due = n.dueOn ? (dayInWords(n.dueOn) ?? n.dueOn) : null;
  const withdrawnDay = n.withdrawnAt ? sentInWords(n.withdrawnAt).replace(/ at .*$/, "") : null;
  const closedDay = n.closedAt ? sentInWords(n.closedAt).replace(/ at .*$/, "") : null;
  const justSent = typeof sent === "string" && /^\d+$/.test(sent) && !n.withdrawnAt;
  // A family's deadline item: the families not done, as far as this person may read them.
  const familyItem = n.toParents && n.dueOn !== null && n.level !== "information" && !n.withdrawnAt;
  const [waiting, consents, template, familyFiles, paper] = await Promise.all([
    familyItem ? readWaitingFamilies(actor, n.id) : Promise.resolve([]),
    n.toParents ? readNoticeConsents(actor.supabase, n.id, (ids) => childNames(actor, ids)) : Promise.resolve(null),
    // The submissions are its sender's (notice_files_given()).
    n.mine && !n.toParents ? readNoticeTemplate(actor.supabase, n.id) : Promise.resolve<NoticeTemplate | null>(null),
    // Its sender and the admin read what it carries (notice_attachments_read).
    n.toParents ? readNoticeFamilyFiles(actor.supabase, n.id) : Promise.resolve(null),
    // The waiting families whose form signed on paper this person may record here, and the slips they may record again (should-have a80, #1779).
    familyItem ? paperFormsOf(actor.supabase, [n.id]) : Promise.resolve<PaperForms>({ families: new Map(), again: new Map() }),
  ]);
  // "Withdraw & edit" only while the corrected notice could be sent (#1683).
  const rewritable = n.mine && !n.takenOver && !n.withdrawnAt && (await mayWriteAgain(actor, n));
  // A teacher in charge of a club writes to its families together, and to one family only where her own reach goes.
  const mayWrite = n.mine && n.audience === "student_group" ? await familiesIMayWriteTo(actor, waiting.map((f) => f.studentId)) : null;
  const reachable = onRahatCount(waiting);
  // The sender's one nudge, on a notice with a deadline not yet done by everyone (R10).
  const remindable = remindableCount({ ...n, familiesOnRahat: reachable });
  // Opened from a Section's notices in Classes: back to them, for the principal and the admin.
  const fromSection = typeof section === "string" && isUuid(section) && seesClasses(actor.role) ? section.toLowerCase() : null;
  const sectionLabel = fromSection ? await readSectionLabel(actor, fromSection) : null;
  const back =
    fromSection && sectionLabel
      ? { href: `/${school}/classes/sections/${fromSection}/notices`, label: classesWords(terms).noticesBack(sectionLabel) }
      : { href: `/${school}/notices`, label: copy.form.back };

  return (
    <section className={`${PAGE_GUTTER} py-12 md:py-16`}>
      <Link href={back.href} className="text-[15px] text-muted hover:text-text underline underline-offset-4 decoration-muted/40">
        {back.label}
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
          {copy.page.to(n.audienceLabel)} · {n.mine && !n.takenOver ? copy.page.sentByYou(when) : copy.page.sentBy(n.senderName, when)}
        </p>
        {due ? <p>{n.leadDays ? copy.page.dueWithLead(due, n.leadDays) : copy.page.due(due)}</p> : null}
      </div>

      {withdrawnDay ? (
        <p className="mt-6 max-w-[44rem] rounded-md border border-edge bg-bg px-5 py-4 text-[18px] font-medium text-text">
          {n.withdrawnByMe ? copy.page.withdrawnByYou(withdrawnDay) : copy.page.withdrawn(n.withdrawnByName ?? n.senderName, withdrawnDay)}
        </p>
      ) : null}
      {closedDay ? (
        <p className="mt-6 max-w-[44rem] rounded-md border border-edge bg-bg px-5 py-4 text-[18px] font-medium text-text">
          {n.closedByMe ? CLOSE_WORDS.closedByYou(closedDay) : CLOSE_WORDS.closed(n.closedByName ?? n.senderName, closedDay)}
        </p>
      ) : null}

      <div className="mt-10 grid grid-cols-1 gap-x-16 gap-y-10 xl:grid-cols-[minmax(0,1fr)_minmax(320px,400px)]">
        <div className="min-w-0">
          {n.body ? (
            <p className={`whitespace-pre-line text-[18px] leading-[1.6] text-text ${PROSE}`}>{n.body}</p>
          ) : (
            <p className="text-[18px] text-muted">{copy.page.noText}</p>
          )}
          {showsTheirReply(n) ? <TheirReply notice={n} copy={copy} /> : null}
          {consents ? (
            <NoticeConsents
              consents={consents}
              schoolId={actor.schoolId}
              again={paper.again.has(n.id) ? { school, noticeId: n.id, students: paper.again.get(n.id)! } : null}
            />
          ) : null}
          {familyFiles ? <NoticeFamilyFiles files={familyFiles} noticeId={n.id} schoolId={actor.schoolId} recipients={n.recipients} /> : null}
          {template ? <NoticeSubmissions template={template} noticeId={n.id} schoolId={actor.schoolId} recipients={n.recipients} /> : null}
          {familyItem ? (
            <WaitingOnFamilies
              school={school}
              waiting={waiting}
              grouped={n.audience !== "child" && n.audience !== "section"}
              canMessage={(f) => n.mine && (mayWrite === null || mayWrite.has(f.studentId))}
              paper={paper.families.has(n.id) ? { noticeId: n.id, families: paper.families.get(n.id)! } : null}
            />
          ) : null}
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
            {n.mine && n.remindedAt ? (
              <p className="text-[15px] leading-[1.5] text-text">
                {n.takenOver
                  ? REMINDER_WORDS.wasReminded(dayOf(n.remindedAt), n.toParents)
                  : n.toParents
                    ? REMINDER_WORDS.families.sent(dayOf(n.remindedAt))
                    : REMINDER_WORDS.sent(dayOf(n.remindedAt))}
              </p>
            ) : null}
            <p className="text-[15px] leading-[1.5] text-muted">{copy.page.noReadState}</p>
          </div>
          {remindable > 0 ? (
            <RemindNotice school={school} noticeId={n.id} left={remindable} toParents={n.toParents} offRahat={waiting.length - reachable} />
          ) : null}
          {offersClose(n.mayClose, waiting.length) ? <CloseNotice school={school} noticeId={n.id} left={waiting.length} /> : null}
          {reached?.for_me ? <DoneOrCopy school={school} schoolId={actor.schoolId} row={reached} copy={copy} terms={terms} myCopy={myCopy} /> : null}
          {reached && offersReply(reached) ? <ReplyToSender school={school} row={reached} /> : null}
          {n.mine && !n.withdrawnAt ? <WithdrawNotice school={school} noticeId={n.id} terms={terms} takenOver={n.takenOver} rewritable={rewritable} /> : null}
        </aside>
      </div>
    </section>
  );
}

type Copy = ReturnType<typeof noticesCopy>;

/** The names of the children whose families' signed copies the person read: every member of staff finds every child by name (students_select_staff). */
async function childNames(actor: NonNullable<Awaited<ReturnType<typeof staffForPage>>>, studentIds: string[]): Promise<Map<string, string>> {
  if (studentIds.length === 0) return new Map();
  const rows = readData(await actor.supabase.from("students").select("id, full_name").eq("school_id", actor.schoolId).in("id", studentIds)) ?? [];
  return new Map(rows.map((r) => [r.id, r.full_name]));
}

/**
 * The families a notice to parents with a deadline is still waiting on
 * (decisions 11 and 19), by Section when it reached several; its sender may
 * write to each family about the child.
 */
function WaitingOnFamilies({
  school,
  waiting,
  grouped,
  canMessage,
  paper,
}: {
  school: string;
  waiting: WaitingFamily[];
  grouped: boolean;
  canMessage: (family: WaitingFamily) => boolean;
  paper: { noticeId: string; families: PaperFamilies } | null;
}) {
  return (
    <section aria-labelledby="waiting-families" className={`mt-10 rounded-md border border-border bg-surface p-5 sm:p-6 space-y-3 ${PROSE}`}>
      <h2 id="waiting-families" className="font-heading font-semibold text-text text-[22px] leading-[1.25]">
        {WAITING_FAMILIES_WORDS.heading}
      </h2>
      {waiting.length === 0 ? (
        <p className="text-[18px] leading-[1.5] text-text">{WAITING_FAMILIES_WORDS.allDone}</p>
      ) : (
        <>
          <p className="text-[18px] leading-[1.5] text-text">{WAITING_FAMILIES_WORDS.count(waiting.length)}</p>
          <WaitingFamilies school={school} families={waiting} grouped={grouped} canMessage={canMessage} paper={paper} />
        </>
      )}
      <p className="text-[15px] leading-[1.5] text-muted">{WAITING_FAMILIES_WORDS.hint}</p>
    </section>
  );
}

/** The family's reply to a notice that asked for one, or where the asking stands. */
function TheirReply({ notice: n, copy }: { notice: { audienceLabel: string; sentAt: string; dueOn: string | null; reply: { text: string; at: string } | null }; copy: Copy }) {
  const closeOn = repliesCloseOn(n.sentAt, n.dueOn);
  const closeDay = dayInWords(closeOn) ?? closeOn;
  return (
    <section aria-labelledby="their-reply" className={`mt-10 rounded-md border border-border bg-surface p-5 sm:p-6 space-y-3 ${PROSE}`}>
      <h2 id="their-reply" className="font-heading font-semibold text-text text-[22px] leading-[1.25]">
        {copy.page.replyHeading}
      </h2>
      {n.reply ? (
        <>
          <p className="text-[15px] leading-[1.5] text-muted">{copy.page.replied(n.audienceLabel, sentInWords(n.reply.at))}</p>
          <p className="whitespace-pre-line text-[18px] leading-[1.6] text-text [overflow-wrap:anywhere]">{n.reply.text}</p>
        </>
      ) : (
        <p className="text-[18px] leading-[1.5] text-text">
          {todayInIndia() > closeOn ? copy.page.replyClosed(closeDay) : copy.page.noReplyYet(closeDay)}
        </p>
      )}
    </section>
  );
}

/** The day of an ISO time in India, in words: "30 October 2026". */
const dayOf = (iso: string) => sentInWords(iso).replace(/ at .*$/, "");

/**
 * Done for a member of staff the notice reached, until they press it, then
 * when they did; nothing on a withdrawn notice, one for their information, or
 * one with no deadline, which they clear from their own list (Harsh, 22
 * December 2026, in place of "I know"). The button builds its own words from `terms` (NoticeDone.tsx).
 * On a notice that carries a template, their copy and "Submit"
 * instead, whatever its level: submitting is their Done (NoticeCopy.tsx).
 */
function DoneOrCopy({
  school,
  schoolId,
  row,
  copy,
  terms,
  myCopy,
}: {
  school: string;
  schoolId: string;
  row: StaffNoticeRow;
  copy: Copy;
  terms: Terms;
  myCopy: MyCopy | null;
}) {
  if (row.withdrawn_at) return null;
  if (myCopy) {
    return (
      <NoticeCopy
        school={school}
        schoolId={schoolId}
        noticeId={row.notice_id}
        copy={myCopy}
        sender={row.sender_name}
        submittedDay={myCopy.submitted ? dayOf(myCopy.submitted.givenAt) : null}
      />
    );
  }
  if (row.due_on === null) return null;
  if (row.done_at) return <p className="text-[18px] leading-[1.5] text-text">{copy.received.doneOn(dayOf(row.done_at))}</p>;
  if (row.level === "information") return null;
  return <NoticeDone school={school} noticeId={row.notice_id} terms={terms} />;
}

/**
 * "Reply to <sender>" (requests, R10; lib/requests/notice-reply.ts): a new
 * conversation to the notice's sender, which nobody else it reached reads.
 */
function ReplyToSender({ school, row }: { school: string; row: StaffNoticeRow }) {
  const words = NOTICE_REPLY_WORDS.notice;
  return (
    <div className="space-y-1">
      <a
        href={noticeReplyHref(school, row.notice_id)}
        aria-describedby="reply-to-sender-hint"
        aria-label={words.replyAria(row.sender_name)}
        className="inline-flex min-h-[44px] items-center rounded-md border border-edge bg-bg px-4 py-2 text-[15px] font-medium text-text hover:border-muted"
      >
        {words.reply}
      </a>
      <p id="reply-to-sender-hint" className="text-[15px] leading-[1.5] text-muted">
        {words.hint(row.sender_name)}
      </p>
    </div>
  );
}

/** The notice as a member of staff it reached sees it, or one sent to the whole school's parents. */
function ReceivedNotice({
  school,
  schoolId,
  row,
  copy,
  terms,
  myCopy,
}: {
  school: string;
  schoolId: string;
  row: StaffNoticeRow;
  copy: Copy;
  terms: Terms;
  myCopy: MyCopy | null;
}) {
  const due = row.due_on ? (dayInWords(row.due_on) ?? row.due_on) : null;
  const level = row.level as "urgent" | "waiting" | "information";
  return (
    <section className={`${PAGE_GUTTER} py-12 md:py-16`}>
      <Link
        href={`/${school}`}
        className="text-[15px] text-muted hover:text-text underline underline-offset-4 decoration-muted/40"
      >
        {copy.received.back}
      </Link>

      <h1 className="mt-6 font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight">{row.title}</h1>
      <div className="mt-3 space-y-1 text-[15px] leading-[1.5] text-muted">
        <p>{copy.received.from(row.sender_name, row.audience_label, sentInWords(row.sent_at))}</p>
        {due ? <p>{row.lead_days ? copy.page.dueWithLead(due, row.lead_days) : copy.page.due(due)}</p> : null}
      </div>

      {row.withdrawn_at ? (
        <p className="mt-6 max-w-[44rem] rounded-md border border-edge bg-bg px-5 py-4 text-[18px] font-medium text-text">
          {copy.received.withdrawn(row.withdrawn_by_name ?? row.sender_name, dayOf(row.withdrawn_at))} {copy.received.withdrawnText}
        </p>
      ) : null}

      <div className="mt-10 grid grid-cols-1 gap-x-16 gap-y-10 xl:grid-cols-[minmax(0,1fr)_minmax(320px,400px)]">
        <div className="min-w-0">
          {row.withdrawn_at ? null : row.body ? (
            <p className={`whitespace-pre-line text-[18px] leading-[1.6] text-text ${PROSE}`}>{row.body}</p>
          ) : (
            <p className="text-[18px] text-muted">{copy.page.noText}</p>
          )}
        </div>

        <aside aria-label={copy.received.aside} className="min-w-0 space-y-6">
          {row.for_me ? (
            <div className="rounded-md border border-border bg-surface p-5 sm:p-6 space-y-3">
              {row.withdrawn_at ? null : (
                <p className="text-[15px] font-medium">
                  {level === "urgent" ? (
                    <span className="inline-flex items-center gap-1.5 font-semibold text-error">
                      <span aria-hidden="true" className="size-2 rounded-full bg-error" />
                      {copy.received.levels.urgent}
                    </span>
                  ) : (
                    <span className="text-text">{copy.received.levels[level] ?? copy.received.levels.information}</span>
                  )}
                </p>
              )}
              {row.reminded_at && !row.done_at && !row.withdrawn_at ? (
                <p className="text-[15px] leading-[1.5] text-text">{REMINDER_WORDS.received(row.sender_name, dayOf(row.reminded_at))}</p>
              ) : null}
              <DoneOrCopy school={school} schoolId={schoolId} row={row} copy={copy} terms={terms} myCopy={myCopy} />
            </div>
          ) : (
            <p className="text-[15px] leading-[1.5] text-muted">{copy.received.schoolWide}</p>
          )}
          {offersReply(row) ? <ReplyToSender school={school} row={row} /> : null}
        </aside>
      </div>
    </section>
  );
}
