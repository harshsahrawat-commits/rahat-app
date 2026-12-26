"use client";

/**
 * "Certificates asked for" on a child's record (the office plan's A3;
 * docs/documents.md, "A certificate a family asks for"), for the office and
 * the admin: each certificate the child's family asked for, by whom and what
 * for. An open one offers "Make certificate", which fills the school's own
 * certificate for the child, or a blank page, as a new document in the
 * person's Workspace, where they check it and issue it or request its issue
 * as any other; "Given", for one handed over on paper; and "Decline", with
 * the reason the family reads. Both ask once before they close the request.
 * While it waits to be issued or signed, there is nothing to do here.
 * Below, the closed ones and how each ended.
 *
 * The page leaves the part out while the family has asked for nothing.
 */

import { useState } from "react";
import { answerCertificateRequest } from "@/app/actions/certificate-requests";
import { makeRequestedCertificate } from "@/app/actions/documents";
import Button from "@/components/ui/Button";
import { istDayOf } from "@/lib/admissions/status-view";
import type { CardTermChoice } from "@/lib/documents/card-records";
import {
  CERTIFICATE_REQUEST_WORDS as w,
  certificateNamed,
  DECLINE_REASON_MAX,
  officeActsOn,
  type OfficeCertificateRequest,
} from "@/lib/documents/certificate-requests";
import type { SchoolFormat } from "@/lib/documents/layouts";
import { COULDNT_REACH, WORKSPACE_WORDS } from "@/lib/documents/words";
import { dayInWords } from "@/lib/school/dates";
import { TextButton } from "../../admin/ui/buttons";
import { SelectField, TextAreaField, WIDTH } from "../../admin/ui/fields";

const H2 = "font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight";
const ALERT = "rounded-md bg-error px-4 py-3 text-[15px] text-on-error";

const dayOf = (iso: string) => dayInWords(istDayOf(iso)) ?? istDayOf(iso);

export default function CertificateRequests({
  school,
  first,
  requests,
  formats,
  terms,
  firstTerm,
}: {
  school: string;
  first: string;
  /** The oldest first, as the database answers them. */
  requests: OfficeCertificateRequest[];
  /** The school's certificates about a child, by name. */
  formats: SchoolFormat[];
  terms: CardTermChoice[];
  firstTerm: string | null;
}) {
  const open = requests.filter((r) => r.closedAt === null && r.takenBackAt === null);
  const closed = requests.filter((r) => r.closedAt !== null || r.takenBackAt !== null).reverse();
  return (
    <section aria-labelledby="certificate-requests" className="mt-10">
      <h2 id="certificate-requests" className={`${H2} scroll-mt-6`}>
        {w.heading}
      </h2>
      <p className="mt-2 max-w-[70ch] text-[15px] leading-[1.55] text-muted">{w.intro(first)}</p>
      {open.length > 0 ? (
        <ul className="mt-4 flex flex-col gap-4">
          {open.map((r) => (
            <li key={r.id} className="rounded-md border border-edge bg-bg p-4">
              <Asked request={r} />
              <OpenRequest school={school} first={first} request={r} formats={formats} terms={terms} firstTerm={firstTerm} />
            </li>
          ))}
        </ul>
      ) : null}
      {closed.length > 0 ? (
        <ul className="mt-5 divide-y divide-border border-y border-border">
          {closed.map((r) => (
            <li key={r.id} className="py-4">
              <Asked request={r} />
              <p className="mt-1 text-[15px] leading-[1.5] text-text">{endWords(r)}</p>
              {r.reply ? <p className="text-[15px] leading-[1.5] text-muted">{w.reason(r.reply)}</p> : null}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

function endWords(r: OfficeCertificateRequest): string {
  if (r.closedAt === null) return w.closed.takenBack(dayOf(r.takenBackAt!));
  const day = dayOf(r.closedAt);
  return r.outcome === "issued" ? w.closed.issued(day) : r.outcome === "given" ? w.closed.given(r.closedByName, day) : w.closed.declined(r.closedByName, day);
}

function Asked({ request: r }: { request: OfficeCertificateRequest }) {
  return (
    <>
      <p className="text-[18px] leading-[1.4] text-text">{r.certificate}</p>
      <p className="mt-0.5 text-[15px] leading-[1.5] text-text">{w.purpose(r.purpose)}</p>
      <p className="text-[15px] leading-[1.5] text-muted">{w.asked(r.askedByName, dayOf(r.askedAt))}</p>
    </>
  );
}

/** What the office does with an open request. */
function OpenRequest({
  school,
  first,
  request: r,
  formats,
  terms,
  firstTerm,
}: {
  school: string;
  first: string;
  request: OfficeCertificateRequest;
  formats: SchoolFormat[];
  terms: CardTermChoice[];
  firstTerm: string | null;
}) {
  const named = certificateNamed(formats, r.certificate);
  const started = r.documentState === "making";
  const [formatId, setFormatId] = useState(named?.id ?? "");
  const [termId, setTermId] = useState(firstTerm ?? terms[0]?.id ?? "");
  const [again, setAgain] = useState(false);
  const [asking, setAsking] = useState<"given" | "declined" | null>(null);
  const [reply, setReply] = useState("");
  const [busy, setBusy] = useState<"make" | "answer" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const format = formats.find((f) => f.id === formatId) ?? null;
  const needsTerm = format?.needs.term ?? false;
  const mayMake = !needsTerm || termId !== "";
  const state = started ? w.state.making(r.madeByName) : r.documentState === "waiting" || r.documentState === "signing" ? w.state[r.documentState] : null;
  const openLink =
    r.documentId && r.documentOpens ? (
      <a
        href={`/${school}/workspace/${r.documentId}`}
        aria-label={`${w.open} ${r.certificate}`}
        className="inline-flex min-h-[44px] items-center text-[16px] text-primary underline underline-offset-4 decoration-primary/40 hover:decoration-primary"
      >
        {w.open}
      </a>
    ) : null;

  async function make() {
    if (busy || !mayMake) return;
    setBusy("make");
    setError(null);
    const made = await makeRequestedCertificate(school, {
      requestId: r.id,
      layoutId: format?.id ?? null,
      termId: needsTerm ? termId : null,
      insteadOf: started ? r.documentId : null,
    }).catch(() => null);
    if (made?.ok) {
      // A plain move: Next.js 15.5 stalls an in-app move from a long page (#252).
      window.location.assign(`/${school}/workspace/${made.value}`);
      return;
    }
    setBusy(null);
    setError(made ? made.error : COULDNT_REACH);
  }

  async function close(outcome: "given" | "declined") {
    if (busy) return;
    setBusy("answer");
    setError(null);
    const done = await answerCertificateRequest(school, { requestId: r.id, outcome, reply: outcome === "declined" ? reply : null }).catch(() => null);
    if (done?.ok) {
      // A plain reload, as Record leaving does: the page can keep its old content after an action's refresh (#252).
      window.location.reload();
      return;
    }
    setBusy(null);
    setError(done ? done.error : COULDNT_REACH);
  }

  if (!officeActsOn(r)) {
    return (
      <div className="mt-2 flex flex-wrap items-center gap-x-6">
        <p className="text-[15px] leading-[1.5] text-text">{state}</p>
        {openLink}
      </div>
    );
  }

  return (
    <div className="mt-2 flex flex-col gap-4">
      {state ? (
        <div className="flex flex-wrap items-center gap-x-6">
          <p className="text-[15px] leading-[1.5] text-text">{state}</p>
          {openLink}
          {again || asking ? null : (
            <TextButton type="button" onClick={() => setAgain(true)}>
              {w.makeAgain}
            </TextButton>
          )}
        </div>
      ) : null}
      {asking === null && (!started || again) ? (
        <>
          {started ? <p className="text-[15px] leading-[1.5] text-muted">{w.startsAgain}</p> : null}
          {/* A school with none of its own has nothing to choose from: the box would hold only "Blank page". */}
          {formats.length === 0 ? <p className="max-w-[70ch] text-[15px] leading-[1.5] text-muted">{w.onlyBlank}</p> : named || started ? null : <p className="max-w-[70ch] text-[15px] leading-[1.5] text-muted">{w.ownPageHint}</p>}
          <div className="flex flex-wrap items-start gap-x-6 gap-y-4">
            {formats.length === 0 ? null : (
              <SelectField id={`certificate-format-${r.id}`} label={w.from} value={formatId} disabled={busy !== null} onChange={(e) => setFormatId(e.target.value)} width={WIDTH.name}>
                {formats.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
                <option value="">{w.ownPage}</option>
              </SelectField>
            )}
            {needsTerm && terms.length > 0 ? (
              <SelectField id={`certificate-term-${r.id}`} label={w.term} value={termId} disabled={busy !== null} onChange={(e) => setTermId(e.target.value)} width={WIDTH.name}>
                {terms.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.marks ? t.name : WORKSPACE_WORDS.fromFormat.termNoMarks(t.name)}
                  </option>
                ))}
              </SelectField>
            ) : null}
          </div>
          {needsTerm && terms.length === 0 ? <p className="text-[15px] leading-[1.5] text-text">{w.noTerms}</p> : null}
        </>
      ) : null}
      {asking === "given" ? <p className="max-w-[70ch] text-[15px] leading-[1.5] text-text">{w.givenSure(first)}</p> : null}
      {asking === "declined" ? (
        <TextAreaField
          id={`certificate-decline-${r.id}`}
          label={w.declineReason}
          hint={w.declineHint(first)}
          value={reply}
          rows={3}
          maxLength={DECLINE_REASON_MAX}
          disabled={busy !== null}
          onChange={(e) => {
            setReply(e.target.value);
            setError(null);
          }}
        />
      ) : null}
      {error ? (
        <p role="alert" className={ALERT}>
          {error}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-3">
        {asking ? (
          <>
            <Button type="button" busy={busy === "answer"} disabled={asking === "declined" && reply.trim() === ""} onClick={() => void close(asking)}>
              {busy === "answer" ? w.closing : asking === "given" ? w.confirmGiven : w.confirmDecline}
            </Button>
            <TextButton
              type="button"
              disabled={busy !== null}
              onClick={() => {
                setAsking(null);
                setError(null);
              }}
            >
              {w.cancel}
            </TextButton>
          </>
        ) : (
          <>
            {!started || again ? (
              <Button type="button" busy={busy === "make"} disabled={!mayMake} aria-label={`${w.make}: ${r.certificate}`} onClick={() => void make()}>
                {busy === "make" ? w.making : w.make}
              </Button>
            ) : null}
            {again ? (
              <TextButton type="button" disabled={busy !== null} onClick={() => setAgain(false)}>
                {w.cancel}
              </TextButton>
            ) : (
              <>
                <Button type="button" variant="secondary" disabled={busy !== null} aria-label={`${w.given}: ${r.certificate}`} onClick={() => setAsking("given")}>
                  {w.given}
                </Button>
                <Button type="button" variant="secondary" disabled={busy !== null} aria-label={`${w.decline}: ${r.certificate}`} onClick={() => setAsking("declined")}>
                  {w.decline}
                </Button>
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}
