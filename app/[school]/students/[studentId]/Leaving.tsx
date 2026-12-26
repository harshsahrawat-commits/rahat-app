"use client";

/**
 * "Leaving the school" on a child's record (the documents' signing tail,
 * S3). Whoever admits children (the office by default) records the last day
 * and the reason with "Record leaving", which asks once, because the child's
 * place and admission end that day (app/actions/leaving.ts). Once recorded,
 * the part says when and why the child leaves (or left, from the day after
 * the last day: #1026), for everyone who may read the child's admission,
 * and offers "Make certificate" to the
 * office and to whoever may issue for the child: a new document in their
 * Workspace filled in from the school's own format, as New document does
 * (createWorkspaceDocumentFromFormat), which opens for them to check. Its
 * Issue panel then starts with the transfer certificate's three signers
 * (lib/admissions/leaving.ts, transferCertificateSigners).
 *
 * When the family has told the school the child is leaving ("Inform school",
 * docs/leaving-plan.md, Part 1), the part says so, and
 * Record leaving is filled in from it: the last day once it is within the 60
 * days the office can record ahead, and the family's reason. A last day told
 * with less notice than the school asks for says so; it is never refused.
 *
 * A wrong last day is put right with "Correct" beside it (CorrectLastDay.tsx,
 * #1871), for whoever records the leaving, and each correction stays under the
 * day with who made it and why.
 *
 * Whoever keeps fees and sees this part (the admin; an office member who
 * keeps fees too) also sees what the family still owes up to the last day,
 * recorded or told, to follow it up during the notice period. Accounts alone
 * never sees this part: a child's admission and the family's notice are not
 * theirs to read. When the school's certificate asks about dues, a line
 * beside Make certificate says never to write the family's arrears on it
 * (audit F-021, item d55). Nothing here holds the certificate back.
 *
 * The page leaves the part out when there is nothing here for the person.
 */

import Link from "next/link";
import { useState } from "react";
import { createWorkspaceDocumentFromFormat } from "@/app/actions/documents";
import { recordLeaving } from "@/app/actions/leaving";
import Button from "@/components/ui/Button";
import { addDays } from "@/lib/calendar/days";
import { LEAVING_DAYS_AHEAD, LEAVING_REASON_MAX, type Leaving as LeavingState } from "@/lib/admissions/leaving";
import type { CardTermChoice } from "@/lib/documents/card-records";
import type { SchoolFormat } from "@/lib/documents/layouts";
import type { LeaverOwed } from "@/lib/fees/owed";
import { COULDNT_REACH, WORKSPACE_WORDS } from "@/lib/documents/words";
import { dayInWords, dayWithWeekday } from "@/lib/school/dates";
import { TextButton } from "../../admin/ui/buttons";
import { SelectField, TextField, WIDTH } from "../../admin/ui/fields";
import ChildLeavingPreview from "./ChildLeavingPreview";
import CorrectLastDay from "./CorrectLastDay";
import { LEAVING_COPY as w } from "./copy";
import { correctionLine, type AlreadyDone, type LastDayCorrection } from "@/lib/leaving/correct-last-day";
import { FAMILY_NOTICE_WORDS, recordLeavingPrefill } from "@/lib/leaving/family-notice";
import { noticeShortWords } from "@/lib/leaving/notice";
import { lateMonthsWords } from "@/lib/fees/not-paid";
import { formatRupees } from "@/lib/pay/payslip";

/** The family's open notice, as the page read it. */
export type FamilyTold = { lastDay: string; reason: string; newSchool: string | null; toldByName: string; toldOn: string };

const H2 = "font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight";
const ALERT = "rounded-md bg-error px-4 py-3 text-[15px] text-on-error";

export default function Leaving({
  school,
  studentId,
  first,
  leaving,
  mayRecord,
  tc,
  today,
  told = null,
  noticeDays = 0,
  owed = null,
  familyDays,
  corrections = [],
  correct = null,
}: {
  school: string;
  studentId: string;
  first: string;
  /** The child's newest admission, or null when the person may not read it. */
  leaving: LeavingState | null;
  /** Whether the person records a child leaving (pupils.admit), and the child is admitted and not archived. */
  mayRecord: boolean;
  /** The school's certificates a transfer certificate can be made from, transfer certificates first; null when the person may not make one. */
  tc: { formats: SchoolFormat[]; terms: CardTermChoice[]; firstTerm: string | null } | null;
  /** Today in India, as the page worked it out on the server, so "leaves" or "left" never depends on the viewer's clock. */
  today: string;
  /** The family's open notice that the child is leaving, read only for whoever records it. */
  told?: FamilyTold | null;
  /** The school's notice period for families, in days. */
  noticeDays?: number;
  /** What the family still owes, for whoever keeps fees, once a last day is recorded or told (audit F-021, item d55); null for anyone else. */
  owed?: LeaverOwed | null;
  /** How many days after the last day the family still reads the child: the school's number, 90 unless it chose another (#1187). */
  familyDays: number;
  /** The corrections made to the last day that stands, newest first (#1871). */
  corrections?: LastDayCorrection[];
  /** For whoever records the leaving, once it is recorded: what was already printed, marked or sent. Null for anyone else. */
  correct?: { alreadyDone: AlreadyDone } | null;
}) {
  const prefill = told ? recordLeavingPrefill(told, today) : null;
  const [asking, setAsking] = useState(false);
  // A family's day too far ahead to record yet leaves the box empty, never today: one press must not record the wrong day.
  const [lastDay, setLastDay] = useState(prefill ? (prefill.lastDay ?? "") : today);
  const [reason, setReason] = useState(prefill?.reason ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [news, setNews] = useState<string | null>(null);

  const formats = tc?.formats ?? [];
  const [formatId, setFormatId] = useState(formats[0]?.id ?? "");
  const format = formats.find((f) => f.id === formatId) ?? null;
  const terms = tc?.terms ?? [];
  const [termId, setTermId] = useState(tc?.firstTerm ?? terms[0]?.id ?? "");
  const [making, setMaking] = useState(false);
  const [makeError, setMakeError] = useState<string | null>(null);

  const left = leaving?.leftOn ?? null;

  async function record(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    const done = await recordLeaving(school, { studentId, lastDay, reason }).catch(() => null);
    if (done?.ok) {
      setAsking(false);
      setNews(w.recorded);
      // A plain reload, so the page shows the day and the reason, and the transfer certificate:
      // Next.js 15.5 can keep a page's old content after a server action's refresh (#252).
      window.location.reload();
      return;
    }
    setBusy(false);
    setError(done ? done.error : COULDNT_REACH);
  }

  async function makeCertificate() {
    if (!format || making) return;
    const needsTerm = format.needs.term;
    if (needsTerm && !termId) return;
    setMaking(true);
    setMakeError(null);
    const made = await createWorkspaceDocumentFromFormat(school, { layoutId: format.id, studentId, termId: needsTerm ? termId : null }).catch(() => null);
    if (made?.ok) {
      // A plain move: Next.js 15.5 stalls an in-app move from a long page (#252).
      window.location.assign(`/${school}/workspace/${made.value}`);
      return;
    }
    setMaking(false);
    setMakeError(made ? made.error : COULDNT_REACH);
  }

  return (
    <section aria-labelledby="child-leaving" className="mt-10">
      <h2 id="child-leaving" className={H2}>
        {w.heading}
      </h2>

      {left ? (
        <div className="mt-3 flex flex-col gap-1 text-[18px] leading-[1.5] text-text">
          <p>{w.left(first, left, today, dayInWords(left) ?? left)}</p>
          {leaving?.reason ? <p className="text-[15px] text-muted">{w.leftReason(leaving.reason)}</p> : null}
          {corrections.map((c, i) => (
            <p key={i} className="max-w-[70ch] text-[15px] text-muted">
              {correctionLine(c)}
            </p>
          ))}
          {correct ? <CorrectLastDay school={school} studentId={studentId} first={first} recorded={left} today={today} familyDays={familyDays} alreadyDone={correct.alreadyDone} /> : null}
        </div>
      ) : mayRecord ? (
        <>
          <p className="mt-2 max-w-[70ch] text-[15px] leading-[1.55] text-muted">{w.intro(first, familyDays)}</p>
          {told ? <FamilyToldLines told={told} noticeDays={noticeDays} from={prefill?.from ?? null} /> : null}
          {asking ? (
            <form noValidate onSubmit={(e) => void record(e)} className="mt-4 flex max-w-[44rem] flex-col gap-4 rounded-md border border-edge bg-bg p-4">
              <TextField
                id="leaving-last-day"
                type="date"
                label={w.lastDay}
                value={lastDay}
                max={addDays(today, LEAVING_DAYS_AHEAD)}
                onChange={(e) => {
                  setLastDay(e.target.value);
                  setError(null);
                }}
                after={dayWithWeekday(lastDay)}
                readOnly={busy}
                width={WIDTH.date}
              />
              {/* The list before Save: what already depends on the child after the typed day (L7b). */}
              <ChildLeavingPreview school={school} studentId={studentId} first={first} day={lastDay} />
              <TextField
                id="leaving-reason"
                label={w.reason}
                hint={w.reasonHint}
                value={reason}
                maxLength={LEAVING_REASON_MAX}
                onChange={(e) => {
                  setReason(e.target.value);
                  setError(null);
                }}
                readOnly={busy}
                width={WIDTH.wide}
              />
              <p className="text-[15px] leading-[1.5] text-text">{w.sure(first)}</p>
              {error ? (
                <p role="alert" className={ALERT}>
                  {error}
                </p>
              ) : null}
              <div className="flex flex-wrap items-center gap-3">
                <Button type="submit" busy={busy} disabled={reason.trim() === "" || lastDay === ""}>
                  {busy ? w.recording : w.recordYes}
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
            <div className="mt-4">
              <Button type="button" variant="secondary" onClick={() => setAsking(true)}>
                {w.record}
              </Button>
            </div>
          )}
        </>
      ) : null}

      {owed ? (
        <p className="mt-3 flex flex-wrap items-baseline gap-x-3 text-[15px] leading-[1.5] text-text">
          <span>{owed.amount > 0 ? w.fees.owed(formatRupees(owed.amount), lateMonthsWords(owed.months)) : w.fees.none}</span>
          {owed.onFeesPage ? (
            <Link href={`/${school}/fees/children/${studentId}`} className="text-muted underline underline-offset-4 decoration-muted/40 hover:text-text">
              {w.fees.open}
            </Link>
          ) : null}
        </p>
      ) : null}

      {news ? (
        <p role="status" className="mt-3 text-[15px] text-text">
          {news}
        </p>
      ) : null}

      {left && tc ? (
        <div className="mt-6 flex max-w-[60rem] flex-col gap-4">
          <h3 className="text-[18px] font-semibold text-text">{w.tc.heading}</h3>
          {formats.length === 0 ? (
            <p className="max-w-[70ch] text-[15px] leading-[1.55] text-muted">{w.tc.none}</p>
          ) : (
            <>
              <p className="max-w-[70ch] text-[15px] leading-[1.55] text-muted">{w.tc.intro(first)}</p>
              {formats.length > 1 || (format?.needs.term ?? false) ? (
                <div className="flex flex-wrap items-start gap-x-6 gap-y-4">
                  {formats.length > 1 ? (
                    <SelectField id="leaving-tc-format" label={w.tc.which} value={formatId} onChange={(e) => setFormatId(e.target.value)} width={WIDTH.name}>
                      {formats.map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.name}
                        </option>
                      ))}
                    </SelectField>
                  ) : null}
                  {format?.needs.term && terms.length > 0 ? (
                    <SelectField id="leaving-tc-term" label={w.tc.term} value={termId} onChange={(e) => setTermId(e.target.value)} width={WIDTH.name}>
                      {terms.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.marks ? t.name : WORKSPACE_WORDS.fromFormat.termNoMarks(t.name)}
                        </option>
                      ))}
                    </SelectField>
                  ) : null}
                </div>
              ) : null}
              {format?.asksDues ? <p className="max-w-[70ch] text-[15px] leading-[1.55] text-text">{w.tc.duesNote}</p> : null}
              {format?.needs.term && terms.length === 0 ? (
                <p className="text-[15px] leading-[1.5] text-text">{w.tc.noTerms}</p>
              ) : (
                <div>
                  <Button type="button" busy={making} disabled={!format || (format.needs.term && !termId)} onClick={() => void makeCertificate()}>
                    {making ? w.tc.making : formats.length > 1 && format ? w.tc.makeNamed(format.name) : w.tc.make}
                  </Button>
                </div>
              )}
              {makeError ? (
                <p role="alert" className={ALERT}>
                  {makeError}
                </p>
              ) : null}
            </>
          )}
        </div>
      ) : null}
    </section>
  );
}

/** What the family told the school, above Record leaving. */
function FamilyToldLines({ told, noticeDays, from }: { told: FamilyTold; noticeDays: number; from: string | null }) {
  const o = FAMILY_NOTICE_WORDS.office;
  const short = noticeShortWords({ lastDay: told.lastDay, from: told.toldOn, noticeDays });
  return (
    <div className="mt-3 flex max-w-[60rem] flex-col gap-1 rounded-md border border-edge bg-bg p-4 text-[15px] leading-[1.5]">
      <p className="text-[16px] font-medium text-text">{o.told(told.toldByName, dayInWords(told.toldOn) ?? told.toldOn, dayWithWeekday(told.lastDay) ?? told.lastDay)}</p>
      {short ? <p className="text-text">{short}.</p> : null}
      <p className="text-muted">{o.reason(told.reason)}</p>
      {told.newSchool ? <p className="text-muted">{o.newSchool(told.newSchool)}</p> : null}
      {from ? <p className="text-text">{o.fromLater(dayWithWeekday(from) ?? from)}</p> : null}
    </div>
  );
}
