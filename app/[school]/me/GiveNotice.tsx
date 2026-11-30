"use client";

/**
 * "Leaving the school" on My details (docs/leaving-plan.md, Part 1): a member
 * of staff gives notice of their last day, with a note for the admin if they
 * like. The day is never refused for coming at short notice: the form says
 * "Less than the school's 30 days' notice" beside it and still sends it (the
 * owner's question 4). Once given, the part shows the notice and "Take back"
 * until the admin confirms it by saving the day in School set-up; once a last
 * day is saved, it says so, and the admin changes it from then on.
 *
 * Each press of "Give notice" carries its own key, so a second press of the
 * same form finds the same notice (give_leaving_notice()).
 */

import { useRef, useState } from "react";
import { giveLeavingNotice, takeBackLeavingNotice } from "@/app/actions/leaving-notice";
import Button from "@/components/ui/Button";
import { COULDNT_REACH } from "@/lib/documents/words";
import { noticeShortWords } from "@/lib/leaving/notice";
import { GIVE_NOTICE_WORDS as w, NOTICE_NOTE_MAX } from "@/lib/leaving/notice-words";
import { PROSE } from "@/lib/page-frame";
import { dayInWords, dayWithWeekday } from "@/lib/school/dates";
import { TextButton } from "../admin/ui/buttons";
import { TextAreaField, TextField, WIDTH } from "../admin/ui/fields";

const H2 = "font-heading font-semibold text-text text-[22px] leading-tight";
const ALERT = "rounded-md bg-error px-4 py-3 text-[15px] text-on-error";

export type MyNotice = { id: string; lastDay: string; note: string | null; givenOn: string };

export default function GiveNotice({
  school,
  today,
  noticeDays,
  joinedOn,
  leftOn,
  notice,
}: {
  school: string;
  /** Today in India, as the page worked it out on the server. */
  today: string;
  /** The school's notice period for staff, in days. */
  noticeDays: number;
  joinedOn: string | null;
  /** The last day the admin saved, if any: from then on the admin changes it. */
  leftOn: string | null;
  /** Their open notice, if any. */
  notice: MyNotice | null;
}) {
  const [asking, setAsking] = useState(false);
  const [lastDay, setLastDay] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [news, setNews] = useState<string | null>(null);
  const [takingBack, setTakingBack] = useState(false);
  const key = useRef<string | null>(null);

  const earliest = joinedOn && joinedOn > today ? joinedOn : today;
  const short = noticeShortWords({ lastDay, from: today, noticeDays });

  async function give(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    key.current ??= crypto.randomUUID();
    const done = await giveLeavingNotice(school, { lastDay, note, key: key.current }).catch(() => null);
    if (done?.ok) {
      // A plain reload, so the page shows the notice: Next.js 15.5 can keep a page's old content after a server action's refresh (#252).
      window.location.reload();
      return;
    }
    setBusy(false);
    setError(done ? done.error : COULDNT_REACH);
  }

  async function takeBack() {
    if (!notice || busy) return;
    setBusy(true);
    setError(null);
    const done = await takeBackLeavingNotice(school, notice.id).catch(() => null);
    if (done?.ok) {
      setNews(w.takenBack);
      window.location.reload();
      return;
    }
    setBusy(false);
    setError(done ? done.error : COULDNT_REACH);
  }

  return (
    <section aria-labelledby="leaving" className="mt-12">
      <h2 id="leaving" className={H2}>
        {w.heading}
      </h2>

      {leftOn ? (
        <p className={`mt-2 text-[16px] leading-[1.5] text-text ${PROSE}`}>{w.saved(dayWithWeekday(leftOn) ?? leftOn)}</p>
      ) : notice ? (
        <div className="mt-2 flex flex-col gap-2">
          <p className={`text-[16px] leading-[1.5] text-text ${PROSE}`}>{w.given(dayWithWeekday(notice.lastDay) ?? notice.lastDay)}</p>
          <p className={`text-[15px] leading-[1.5] text-muted ${PROSE}`}>{w.givenOn(dayInWords(notice.givenOn) ?? notice.givenOn)}</p>
          {notice.note ? <p className={`text-[15px] leading-[1.5] text-muted ${PROSE}`}>{w.yourNote(notice.note)}</p> : null}
          {takingBack ? (
            <div className="mt-2 flex flex-col gap-3 rounded-md border border-edge bg-bg p-4">
              <p className="text-[15px] leading-[1.5] text-text">{w.takeBackSure}</p>
              <div className="flex flex-wrap items-center gap-3">
                <Button type="button" busy={busy} onClick={() => void takeBack()}>
                  {busy ? w.takingBack : w.takeBackYes}
                </Button>
                <TextButton type="button" disabled={busy} onClick={() => setTakingBack(false)}>
                  {w.keep}
                </TextButton>
              </div>
            </div>
          ) : (
            <div className="mt-2">
              <Button type="button" variant="secondary" onClick={() => setTakingBack(true)}>
                {w.takeBack}
              </Button>
            </div>
          )}
        </div>
      ) : (
        <>
          <p className={`mt-2 text-muted text-[15px] leading-[1.5] ${PROSE}`}>{w.intro(noticeDays)}</p>
          {asking ? (
            <form noValidate onSubmit={(e) => void give(e)} className="mt-4 flex max-w-[44rem] flex-col gap-4 rounded-md border border-edge bg-bg p-4">
              <TextField
                id="notice-last-day"
                type="date"
                label={w.lastDay}
                value={lastDay}
                min={earliest}
                onChange={(e) => {
                  setLastDay(e.target.value);
                  // A changed day or note is a new press: a key kept from before would bring back the old notice.
                  key.current = null;
                  setError(null);
                }}
                after={[dayWithWeekday(lastDay), short].filter(Boolean).join(". ") || null}
                readOnly={busy}
                width={WIDTH.date}
              />
              <TextAreaField
                id="notice-note"
                label={w.note}
                hint={w.noteHint}
                value={note}
                maxLength={NOTICE_NOTE_MAX}
                rows={3}
                onChange={(e) => {
                  setNote(e.target.value);
                  // A changed day or note is a new press: a key kept from before would bring back the old notice.
                  key.current = null;
                  setError(null);
                }}
                readOnly={busy}
              />
              <p className="text-[15px] leading-[1.5] text-text">{w.sure}</p>
              {error ? (
                <p role="alert" className={ALERT}>
                  {error}
                </p>
              ) : null}
              <div className="flex flex-wrap items-center gap-3">
                <Button type="submit" busy={busy} disabled={lastDay === ""}>
                  {busy ? w.sending : w.send}
                </Button>
                <TextButton
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setAsking(false);
                    setError(null);
                  }}
                >
                  {w.cancel}
                </TextButton>
              </div>
            </form>
          ) : (
            <div className="mt-3">
              <Button type="button" variant="secondary" onClick={() => setAsking(true)}>
                {w.give}
              </Button>
            </div>
          )}
        </>
      )}

      {error && !asking ? (
        <p role="alert" className={`mt-3 ${ALERT}`}>
          {error}
        </p>
      ) : null}
      {news ? (
        <p role="status" className="mt-3 text-[15px] text-text">
          {news}
        </p>
      ) : null}
    </section>
  );
}
