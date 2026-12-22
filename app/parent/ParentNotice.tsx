"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { TextAreaField } from "@/app/[school]/admin/ui/fields";
import { todayInIndia } from "@/lib/attendance/register";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import { dayInWords } from "@/lib/school/dates";
import { REPLY_LIMIT, sentInWords } from "@/lib/notices/compose";
import { noticeKey, PARENT_NOTICE_COPY, readByOpening, repliesOpen, type FamilyNotice } from "@/lib/notices/parent-items";
import { REMINDER_WORDS } from "@/lib/notices/reminder";
import type { FamilyCarry } from "@/lib/documents/signing/family-items";
import { FAMILY_SIGNING_SCREEN_WORDS } from "@/lib/documents/words";
import { fetchNotice, fetchNoticePage, markNoticeDone, replyToNotice, type NoticePage } from "./parent-api";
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
 * A notice with a deadline that needs the family carries Done until a parent
 * presses it, then the day it was pressed. The first press counts for the
 * whole family: every child it reached, and their other parent too (POST
 * /api/parent/notices/[noticeId]/done). The item then leaves the lists and
 * the bell at once (ParentLists.tsx). One without a deadline only gives news:
 * opening it here is reading it, with nothing to press (Harsh, 22 December
 * 2026), and it says the day the family read it. A notice that asked the
 * family for a reply carries a box to write it in instead, until a parent
 * sends one or replies close; then the reply, or that they closed. A
 * withdrawn notice says so, without its text. The school is never told who has
 * read it.
 *
 * A notice can also carry an issued document, and ask each family to sign it
 * (the signing tail's S4; NoticeCarries.tsx): then the document and a signing
 * card sit under its words, and Done waits for the signature instead of a
 * press, because the finished signed copy is what marks the family done.
 *
 * Everything arrives through GET /api/parent/notices/[noticeId], like every
 * other parent page; an id that isn't the family's is answered in the
 * endpoint's own words. The page uses the whole screen (lib/page-frame.ts):
 * the words on the left, what it asks on the right.
 */
export default function ParentNotice({ noticeId }: { noticeId: string }) {
  const { reread } = useParentLists();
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

  // Opening one that only gives news is reading it, so it is stored once the
  // words are on the screen. If that fails, nothing is said: the notice still
  // waits, and the next opening stores it.
  const unread = page?.ok === true && page.value.notice.doneAt === null && readByOpening(page.value.notice);
  useEffect(() => {
    if (!unread) return;
    void markNoticeDone(noticeId).then((stored) => {
      if (!stored.ok) return;
      const doneAt = new Date().toISOString();
      setPage((now) =>
        now?.ok && now.value.notice.id === noticeId ? { ok: true, value: { ...now.value, notice: { ...now.value.notice, doneAt } } } : now,
      );
      reread();
    });
  }, [unread, noticeId, reread]);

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
  onChange,
  onPage,
}: {
  notice: FamilyNotice;
  carries: FamilyCarry[];
  photo: boolean;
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
      ) : null}

      <div className="mt-10 grid grid-cols-1 gap-x-16 gap-y-10 xl:grid-cols-[minmax(0,1fr)_minmax(320px,400px)]">
        <div className="min-w-0">
          {n.withdrawnAt ? null : n.body ? (
            <p className={`whitespace-pre-line text-[18px] leading-[1.6] text-text [overflow-wrap:anywhere] ${PROSE}`}>{n.body}</p>
          ) : (
            <p className="text-[18px] text-muted">{COPY.noText}</p>
          )}
          {n.withdrawnAt ? null : <NoticeCarries notice={n} carries={carries} photo={photo} onChange={reload} />}
          {n.asksReply && !n.withdrawnAt ? <Reply notice={n} onChange={onChange} /> : null}
        </div>

        {n.withdrawnAt ? null : (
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
              {n.remindedAt && !n.doneAt && n.level !== "information" ? (
                <p className="text-[15px] leading-[1.5] text-text">{REMINDER_WORDS.families.received(n.senderName, dayOf(n.remindedAt))}</p>
              ) : null}
              <DoneOrRead notice={n} waits={asksOfFamily(carries)} onChange={onChange} />
            </div>
          </aside>
        )}
      </div>
    </>
  );
}

/**
 * Done, on a notice with a deadline, until a parent presses it, then the day
 * they did; the day the family read one that only gives news; nothing on a
 * notice for information, or on one that asks for a reply. A notice that waits
 * on the family's signature has no button: it says that signing is what makes
 * it done.
 */
function DoneOrRead({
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
  if (n.asksReply) return null;
  if (n.doneAt) {
    return (
      <p className="text-[18px] leading-[1.5] text-text">
        {n.dueOn ? COPY.doneOn(dayOf(n.doneAt)) : COPY.readOn(dayOf(n.doneAt))}
      </p>
    );
  }
  if (n.level === "information" || readByOpening(n)) return null;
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
