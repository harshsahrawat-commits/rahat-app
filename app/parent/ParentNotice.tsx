"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { TextAreaField } from "@/app/[school]/admin/ui/fields";
import { todayInIndia } from "@/lib/attendance/register";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import { dayInWords } from "@/lib/school/dates";
import { REPLY_LIMIT, sentInWords } from "@/lib/notices/compose";
import { levelShown, noticeKey, PARENT_NOTICE_COPY, repliesOpen, type FamilyNotice } from "@/lib/notices/parent-items";
import { REMINDER_WORDS } from "@/lib/notices/reminder";
import { CLOSE_WORDS } from "@/lib/notices/closing";
import type { FamilyCarry } from "@/lib/documents/signing/family-items";
import { FAMILY_SIGNING_SCREEN_WORDS } from "@/lib/documents/words";
import NoticeFiles from "@/components/notices/NoticeFiles";
import type { NoticeFile } from "@/lib/notices/added-files";
import { fetchNotice, fetchNoticePage, markNoticeDone, noticeFileHref, replyToNotice, type NoticePage } from "./parent-api";
import { failedHeading, type Loaded } from "./parent-view";
import { PARENT_COPY } from "./copy";
import { useParentLists } from "./ParentLists";
import NoticeCarries, { asksOfFamily } from "./NoticeCarries";

const COPY = PARENT_NOTICE_COPY.page;

/** The day of an ISO time in India, in words: "30 October 2026". */
const dayOf = (iso: string) => sentInWords(iso).replace(/ at .*$/, "");

/** The one thing the page asks, filled, as a card's button is (components/app/WaitingCard.tsx). */
const PRESS =
  "inline-flex shrink-0 items-center justify-center min-h-[44px] px-5 rounded-md bg-primary text-on-primary text-[15px] font-medium hover:bg-primary-hover cursor-pointer disabled:cursor-wait focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2";

/**
 * One notice the school sent the family, opened from "Waiting for you", "For
 * your information" or the bell (docs/build-plan.md, decisions 6 and 6a; the
 * owner's answers of 29 October 2026): its words, from whom, to whom and
 * when, which of the children it is for, its deadline, and how urgent it is.
 *
 * A notice that needs the family by a deadline carries Done until a parent
 * presses it, then the day it was pressed. The first press counts for the
 * whole family: every child it reached, and their other parent too (POST
 * /api/parent/notices/[noticeId]/done). The item then leaves the lists and the
 * bell at once (ParentLists.tsx). One with no deadline has nothing to press
 * here (Harsh, 22 December 2026, who turned down "I know"): it leaves a
 * parent's list when they clear it there. A notice that asked the
 * family for a reply carries a box to write it in instead, until a parent
 * sends one or replies close; then the reply, or that they closed. A
 * withdrawn notice says so, without its text. One its sender closed after its
 * deadline (should-have a46) says so too, and keeps its text and what the
 * family already gave, but takes no press, reply, upload or signature. Opening
 * it stores nothing, so nobody is told who has read it (audit F-076).
 *
 * A notice can also carry an issued document, and ask each family to sign it
 * (the signing tail's S4; NoticeCarries.tsx): then the document and a signing
 * card sit under its words, and Done waits for the signature instead of a
 * press, because the finished signed copy is what marks the family done.
 *
 * And the PDFs and photos its sender added, such as a form the child was also
 * given on paper (Harsh, 22 December 2026), are listed right under its words,
 * each opening in a tab of its own.
 *
 * Everything arrives through GET /api/parent/notices/[noticeId], like every
 * other parent page; an id that isn't the family's is answered in the
 * endpoint's own words. The page uses the whole screen (lib/page-frame.ts):
 * the words on the left, what it asks on the right.
 */
export default function ParentNotice({ noticeId }: { noticeId: string }) {
  const [page, setPage] = useState<Loaded<NoticePage> | null>(null);

  useEffect(() => {
    let live = true;
    setPage(null);
    void fetchNoticePage(noticeId).then((result) => {
      if (live) setPage(result);
    });
    return () => {
      live = false;
    };
  }, [noticeId]);

  return (
    <section className={`${PAGE_GUTTER} py-10 sm:py-14`}>
      <Link href="/parent" className="text-[15px] text-muted hover:text-text underline underline-offset-4 decoration-muted/40">
        {COPY.back}
      </Link>

      {page === null ? (
        <p role="status" aria-live="polite" className="mt-6 text-muted text-[18px]">
          {PARENT_COPY.loading}
        </p>
      ) : !page.ok ? (
        <div className="mt-6 max-w-[720px]">
          <h1 className="font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight">
            {failedHeading(page)}
          </h1>
          {/* The endpoint's own words, unrewritten. */}
          <p className="mt-4 text-muted text-[18px] leading-[1.6]">{page.error}</p>
        </div>
      ) : (
        <Notice
          notice={page.value.notice}
          carries={page.value.carries}
          photo={page.value.photo}
          files={page.value.files}
          onChange={(n) => setPage({ ok: true, value: { ...page.value, notice: n } })}
          onPage={(p) => setPage({ ok: true, value: p })}
        />
      )}
    </section>
  );
}

function Notice({
  notice: n,
  carries,
  photo,
  files,
  onChange,
  onPage,
}: {
  notice: FamilyNotice;
  carries: FamilyCarry[];
  photo: boolean;
  files: NoticeFile[];
  onChange: (n: FamilyNotice) => void;
  onPage: (p: NoticePage) => void;
}) {
  const { drop } = useParentLists();
  const due = n.dueOn ? (dayInWords(n.dueOn) ?? n.dueOn) : null;

  /** Read the notice again after a signing step; the family's last signature marks it done, so it leaves the lists. */
  async function reload() {
    const again = await fetchNoticePage(n.id);
    if (!again.ok) return;
    if (again.value.notice.doneAt && !n.doneAt) drop({ schoolId: n.schoolId, key: noticeKey(n.id) });
    onPage(again.value);
  }

  return (
    <>
      <h1 className="mt-6 font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight">{n.title}</h1>
      <div className="mt-3 space-y-1 text-[15px] leading-[1.5] text-muted">
        <p>{COPY.from(n.senderName, n.audienceLabel, sentInWords(n.sentAt))}</p>
        <p>{COPY.for(n.children.map((c) => c.name))}</p>
        {due ? <p>{n.leadDays ? COPY.dueWithLead(due, n.leadDays) : COPY.due(due)}</p> : null}
      </div>

      {n.withdrawnAt ? (
        <p className="mt-6 max-w-[44rem] rounded-md border border-edge bg-bg px-5 py-4 text-[18px] font-medium text-text">
          {COPY.withdrawn(n.withdrawnByName ?? n.senderName, dayOf(n.withdrawnAt))}
        </p>
      ) : n.closedAt ? (
        <p className="mt-6 max-w-[44rem] rounded-md border border-edge bg-bg px-5 py-4 text-[18px] font-medium text-text">
          {CLOSE_WORDS.family(n.closedByName ?? n.senderName, dayOf(n.closedAt))}
        </p>
      ) : null}

      <div className="mt-10 grid grid-cols-1 gap-x-16 gap-y-10 xl:grid-cols-[minmax(0,1fr)_minmax(320px,400px)]">
        <div className="min-w-0">
          {n.withdrawnAt ? null : n.body ? (
            <p className={`whitespace-pre-line text-[18px] leading-[1.6] text-text [overflow-wrap:anywhere] ${PROSE}`}>{n.body}</p>
          ) : (
            <p className="text-[18px] text-muted">{COPY.noText}</p>
          )}
          {n.withdrawnAt ? null : <NoticeFiles files={files} at={(id) => noticeFileHref(n.id, id)} />}
          {n.withdrawnAt ? null : <NoticeCarries notice={n} carries={carries} photo={photo} onChange={reload} />}
          {n.asksReply && !n.withdrawnAt ? <Reply notice={n} onChange={onChange} /> : null}
        </div>

        {!levelShown(n) ? null : (
          <aside aria-label={COPY.aside} className="min-w-0">
            <div className="rounded-md border border-border bg-surface p-5 sm:p-6 space-y-3">
              <p className="text-[15px] font-medium">
                {n.level === "urgent" ? (
                  <span className="inline-flex items-center gap-1.5 font-semibold text-error">
                    <span aria-hidden="true" className="size-2 rounded-full bg-error" />
                    {COPY.levels.urgent}
                  </span>
                ) : (
                  <span className="text-text">{COPY.levels[n.level]}</span>
                )}
              </p>
              {n.remindedAt && !n.doneAt && !n.closedAt && n.level !== "information" ? (
                <p className="text-[15px] leading-[1.5] text-text">{REMINDER_WORDS.families.received(n.senderName, dayOf(n.remindedAt))}</p>
              ) : null}
              <Done notice={n} waits={asksOfFamily(carries)} onChange={onChange} />
            </div>
          </aside>
        )}
      </div>
    </>
  );
}

/**
 * Done until a parent presses it, then the day they did; nothing on a notice
 * for information, on one with no deadline, or on one that asks for a reply. A
 * notice that waits on the family's signature has no button: it says that
 * signing is what makes it done.
 */
function Done({
  notice: n,
  waits,
  onChange,
}: {
  notice: FamilyNotice;
  /** What the notice's Done waits on, when it asks the family to sign or upload. */
  waits: "sign" | "file" | "both" | null;
  onChange: (n: FamilyNotice) => void;
}) {
  const { drop } = useParentLists();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // A reply is its own answer: the reply box already says when the family replied.
  if (n.asksReply || n.dueOn === null) return null;
  // Closed by its sender after its deadline: the line at the top says so, and it takes no press.
  if (n.closedAt && !n.doneAt) return null;
  if (n.doneAt) return <p className="text-[18px] leading-[1.5] text-text">{COPY.doneOn(dayOf(n.doneAt))}</p>;
  if (n.level === "information") return null;
  if (waits) return <p className="text-[15px] leading-[1.5] text-text">{FAMILY_SIGNING_SCREEN_WORDS.doneFollows(waits)}</p>;

  async function press() {
    setPending(true);
    setError(null);
    const done = await markNoticeDone(n.id);
    if (!done.ok) {
      setError(done.error);
      setPending(false);
      return;
    }
    drop({ schoolId: n.schoolId, key: noticeKey(n.id) });
    // Read it again, so the page says where it stands: done, or withdrawn meanwhile.
    const again = await fetchNotice(n.id);
    onChange(again.ok ? again.value : { ...n, doneAt: new Date().toISOString() });
  }

  return (
    <div className="space-y-3">
      <p className="text-[15px] leading-[1.5] text-muted">{COPY.doneHint}</p>
      <button
        type="button"
        disabled={pending}
        aria-label={`${COPY.done}: ${n.title}`}
        onClick={() => void press()}
        className={PRESS}
      >
        {pending ? COPY.saving : COPY.done}
      </button>
      {error ? (
        <p role="alert" className="text-[15px] leading-[1.5] text-primary-hover">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/**
 * The family's reply to a notice that asked for one: a box to write it in
 * while replies are open, then what a parent sent, or that replies closed.
 * The first reply counts for the family and marks the notice done.
 */
function Reply({ notice: n, onChange }: { notice: FamilyNotice; onChange: (n: FamilyNotice) => void }) {
  const { drop } = useParentLists();
  const [text, setText] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const closeDay = n.repliesCloseOn ? (dayInWords(n.repliesCloseOn) ?? n.repliesCloseOn) : "";

  const frame = `mt-10 rounded-md border border-border bg-surface p-5 sm:p-6 space-y-3 ${PROSE}`;
  const heading = (
    <h2 id="your-reply" className="font-heading font-semibold text-text text-[22px] leading-[1.25]">
      {COPY.replyLabel}
    </h2>
  );

  if (n.reply) {
    return (
      <section aria-labelledby="your-reply" className={frame}>
        {heading}
        <p className="text-[15px] leading-[1.5] text-muted">{COPY.repliedOn(sentInWords(n.reply.at))}</p>
        <p className="whitespace-pre-line text-[18px] leading-[1.6] text-text [overflow-wrap:anywhere]">{n.reply.text}</p>
      </section>
    );
  }
  // Closed by its sender after its deadline, unanswered: the line at the top says so.
  if (n.closedAt) return null;
  if (!repliesOpen(n, todayInIndia())) {
    return (
      <section aria-labelledby="your-reply" className={frame}>
        {heading}
        <p className="text-[18px] leading-[1.5] text-text">{COPY.closed(closeDay)}</p>
      </section>
    );
  }

  async function send() {
    const words = text.trim();
    if (!words) return setError(COPY.empty);
    if (words.length > REPLY_LIMIT) return setError(COPY.tooLong);
    setPending(true);
    setError(null);
    const sent = await replyToNotice(n.id, words);
    if (!sent.ok) {
      setError(sent.error);
      setPending(false);
      return;
    }
    drop({ schoolId: n.schoolId, key: noticeKey(n.id) });
    const again = await fetchNotice(n.id);
    const now = new Date().toISOString();
    onChange(again.ok ? again.value : { ...n, reply: { text: words, at: now }, doneAt: n.doneAt ?? now });
  }

  return (
    <section aria-labelledby="your-reply" className={frame}>
      {heading}
      <TextAreaField
        id="notice-reply"
        label={<span className="sr-only">{COPY.replyLabel}</span>}
        hint={`${COPY.replyHint(n.senderName, closeDay)} ${COPY.replyCount(text.length)}.`}
        error={error}
        value={text}
        onChange={(e) => setText(e.target.value)}
        maxLength={REPLY_LIMIT}
        rows={5}
        readOnly={pending}
        width="w-full"
      />
      <button type="button" disabled={pending} onClick={() => void send()} className={PRESS}>
        {pending ? COPY.sending : COPY.send}
      </button>
    </section>
  );
}
