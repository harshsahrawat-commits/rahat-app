"use client";

/**
 * The Documents part of a child's page under Students (the documents' core,
 * pull request 10, part c): what the school issued for the child, as
 * lib/documents/child-documents.ts reads it for the person. The newest
 * first, a corrected document with its earlier copy right below it, marked
 * Replaced and still there to download (the owner's answer of 3 November
 * 2026). Each line names its number, the day, who issued it, and whether the
 * family sees it on Rahat; whoever may issue for the child can show one to
 * the family from here, as from the document's own page, and press Correct
 * it on a copy still standing, which opens the document it was issued from
 * with that copy named, so its next Issue replaces it (part c, second half).
 * A fee certificate for income tax that counted a payment since returned or
 * cancelled is marked No longer valid, so nobody hands it to a parent.
 *
 * Then the files the family uploaded because a notice asked for them (S6),
 * "From the family", to download.
 *
 * Below them, the forms the child's family signed (the signing tail's S4c;
 * decision 9): each finished signed copy the person may read, with the
 * family's answers and the day it was signed, to download with Rahat's
 * certificate of completion at its end, or the photo of a slip signed in
 * ink (a80). Whoever recorded a slip, or the admin, may mark one recorded
 * beside the wrong child a Mistake, once asked to be sure: it leaves the
 * list, and the family is asked to sign again unless another answer stands.
 *
 * The part is left out when the person may read nothing here (the page
 * decides), so it never says "nothing issued" to someone who simply cannot
 * see the child's documents.
 */

import { useState } from "react";
import { showIssuedDocumentToFamily } from "@/app/actions/issue";
import { markPaperFormMistake } from "@/app/actions/paper-forms";
import PaperSlip from "../../notices/PaperSlip";
import Button from "@/components/ui/Button";
import type { ChildDocument } from "@/lib/documents/child-documents";
import {
  CHILD_DOCUMENTS_WORDS as w,
  CHILD_FAMILY_FILES_WORDS,
  CHILD_SIGNED_WORDS,
  COULDNT_REACH,
  FAMILY_SIGNING_WORDS,
  ISSUE_WORDS,
  PAPER_FORM_WORDS,
} from "@/lib/documents/words";
import type { ChildFamilyFile } from "@/lib/documents/signing/family-file-reads";
import type { SignedCopyRow } from "@/lib/parent/documents";
import { dayInWords } from "@/lib/school/dates";

const H2 = "font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight";
const QUIET = "inline-flex min-h-[40px] items-center rounded-md px-2 text-[15px] text-muted hover:text-text";

/** The day a copy was signed, in India, in words: "12 November 2026". */
function signedOn(iso: string): string {
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
  return dayInWords(day) ?? day;
}

export default function ChildDocuments({
  school,
  schoolId,
  studentId,
  first,
  documents,
  signed,
  family,
  mayIssue,
  kinds,
}: {
  school: string;
  schoolId: string;
  studentId: string;
  first: string;
  documents: ChildDocument[];
  signed: SignedCopyRow[];
  /** Files the family uploaded in answer to notices (S6). */
  family: ChildFamilyFile[];
  mayIssue: boolean;
  /** The kinds of document this person issues for the child (20261221230000): Correct and Show family follow them. */
  kinds: string[];
}) {
  const [asking, setAsking] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  // A slip the person is being asked about, and the one being marked.
  const [wrong, setWrong] = useState<string | null>(null);
  const markMistake = async (paperId: string) => {
    setBusy(paperId);
    setProblem(null);
    try {
      const done = await markPaperFormMistake(school, { paperId, studentId });
      if (!done.ok) setProblem(done.error);
      // A plain page load redraws Signed forms without the slip (a router refresh could stall, #252).
      else window.location.reload();
    } catch {
      // No answer at all (the wifi down, a new version deployed meanwhile): the slip still stands, so say so.
      setProblem(COULDNT_REACH);
    } finally {
      setBusy(null);
      setWrong(null);
    }
  };

  const show = async (entry: ChildDocument) => {
    setBusy(entry.id);
    setProblem(null);
    try {
      const done = await showIssuedDocumentToFamily(school, { issueId: entry.id, documentId: entry.sourceDocumentId, studentId });
      if (!done.ok) setProblem(done.error);
    } finally {
      setBusy(null);
      setAsking(null);
    }
  };

  return (
    // "documents" is where a link to a child's documents opens.
    <section id="documents" aria-labelledby="child-documents" className="mt-10 scroll-mt-6">
      <h2 id="child-documents" className={H2}>
        {w.heading}
      </h2>
      {documents.length === 0 ? (
        <p className="mt-3 max-w-[70ch] text-[15px] text-muted">{w.none(first)}</p>
      ) : (
        <>
          <p className="mt-2 max-w-[70ch] text-[15px] leading-[1.55] text-muted">{w.hint(first)}</p>
          <ul className="mt-4 divide-y divide-border border-y border-border">
            {documents.map((entry) => {
              const replaced = entry.replacedBy !== null;
              // One already replaced says only that, as the family's list does.
              const lapsed = !entry.stands && !replaced;
              return (
                <li key={entry.id} className={`flex flex-wrap items-start gap-x-6 gap-y-2 py-4 ${replaced ? "pl-6 sm:pl-10" : ""}`}>
                  <div className="min-w-0 flex-1">
                    <p className={`text-[18px] leading-[1.4] ${replaced || lapsed ? "text-muted" : "text-text"}`}>
                      {entry.title}
                      {replaced ? <span className="ml-3 rounded-sm border border-border px-1.5 py-0.5 text-[13px] text-muted">{w.replacedTag}</span> : null}
                      {lapsed ? <span className="ml-3 rounded-sm border border-border px-1.5 py-0.5 text-[13px] text-muted">{w.lapsedTag}</span> : null}
                    </p>
                    <p className="mt-1 text-[15px] text-muted tabular-nums">
                      {w.line(entry.number, dayInWords(entry.issuedOn) ?? entry.issuedOn, entry.issuedByName)}
                    </p>
                    <p className="mt-0.5 text-[15px] text-muted">
                      {[
                        entry.replacedBy ? w.replacedBy(entry.replacedBy) : null,
                        lapsed ? w.lapsed : null,
                        entry.replaces ? w.replaces(entry.replaces) : null,
                        entry.shownToFamily ? ISSUE_WORDS.shown : ISSUE_WORDS.notShown,
                      ]
                        .filter(Boolean)
                        .join(" ")}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <a href={`/api/issued/${entry.id}/pdf?school=${schoolId}`} className={`${QUIET} underline underline-offset-4`}>
                      {ISSUE_WORDS.download}
                    </a>
                    {mayIssue && kinds.includes(entry.kind) && !replaced && entry.sourceDocumentId ? (
                      // A plain link: Next.js 15.5 stalls an in-app move from a long page (#252).
                      <a
                        href={`/${school}/workspace/${entry.sourceDocumentId}?correct=${entry.id}`}
                        className={`${QUIET} underline underline-offset-4`}
                      >
                        {ISSUE_WORDS.correct}
                      </a>
                    ) : null}
                    {mayIssue && kinds.includes(entry.kind) && !entry.shownToFamily && entry.kind !== "report_card" && asking !== entry.id ? (
                      <Button type="button" variant="secondary" onClick={() => setAsking(entry.id)}>
                        {ISSUE_WORDS.showFamily}
                      </Button>
                    ) : null}
                  </div>
                  {asking === entry.id ? (
                    <div className="flex basis-full flex-wrap items-center gap-2 border-t border-border pt-2 text-[15px]">
                      <p className="min-w-0 flex-1 text-text">{ISSUE_WORDS.showFamilySure}</p>
                      <Button type="button" busy={busy === entry.id} onClick={() => void show(entry)}>
                        {ISSUE_WORDS.showFamilyYes}
                      </Button>
                      <button type="button" className={QUIET} onClick={() => setAsking(null)}>
                        {ISSUE_WORDS.cancel}
                      </button>
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </>
      )}
      {signed.length > 0 ? (
        <>
          <h3 className="mt-8 font-heading font-semibold text-text text-[20px] leading-[1.3]">{CHILD_SIGNED_WORDS.heading}</h3>
          <p className="mt-2 max-w-[70ch] text-[15px] leading-[1.55] text-muted">{CHILD_SIGNED_WORDS.hint}</p>
          <ul className="mt-4 divide-y divide-border border-y border-border">
            {signed.map((copy) => (
              <li key={copy.id} className="flex flex-wrap items-start gap-x-6 gap-y-2 py-4">
                <div className="min-w-0 flex-1">
                  <p className="text-[18px] leading-[1.4] text-text">{copy.title}</p>
                  <p className="mt-1 text-[15px] text-muted tabular-nums">
                    {(copy.paper ? CHILD_SIGNED_WORDS.paperLine : CHILD_SIGNED_WORDS.line)(copy.number, signedOn(copy.completedAt))}
                  </p>
                  {copy.answers.length > 0 ? (
                    <p className="mt-0.5 text-[15px] text-text">
                      {CHILD_SIGNED_WORDS.answer(copy.answers.map((a) => FAMILY_SIGNING_WORDS.answers[a] ?? a))}
                    </p>
                  ) : null}
                  {copy.replaced ? <p className="mt-0.5 text-[15px] text-muted">{PAPER_FORM_WORDS.replaced}</p> : null}
                </div>
                {copy.paper ? (
                  <div className="flex flex-wrap items-center gap-2">
                    {/* The photo of the slip signed in ink (a80). */}
                    <a href={`/api/paper/${copy.id}?school=${schoolId}`} className={`${QUIET} underline underline-offset-4`}>
                      {CHILD_SIGNED_WORDS.photo}
                    </a>
                    {copy.canMarkMistake && wrong !== copy.id ? (
                      <Button type="button" variant="secondary" aria-label={PAPER_FORM_WORDS.mistakeAria(copy.title)} onClick={() => setWrong(copy.id)}>
                        {PAPER_FORM_WORDS.mistake}
                      </Button>
                    ) : null}
                  </div>
                ) : (
                  <a href={`/api/signed/${copy.id}/pdf?school=${schoolId}`} className={`${QUIET} underline underline-offset-4`}>
                    {CHILD_SIGNED_WORDS.download}
                  </a>
                )}
                {copy.recordAgain ? (
                  // The slip that stands, recorded again to correct its answer (#1779), by whoever may record the family's slip.
                  <PaperSlip school={school} noticeId={copy.recordAgain.noticeId} studentId={studentId} name={first} about={copy.title} again />
                ) : null}
                {wrong === copy.id ? (
                  <div className="flex basis-full flex-wrap items-center gap-2 border-t border-border pt-2 text-[15px]">
                    <p className="min-w-0 flex-1 text-text">{PAPER_FORM_WORDS.mistakeSure}</p>
                    <Button type="button" busy={busy === copy.id} onClick={() => void markMistake(copy.id)}>
                      {PAPER_FORM_WORDS.mistakeYes}
                    </Button>
                    <button type="button" className={QUIET} onClick={() => setWrong(null)}>
                      {PAPER_FORM_WORDS.cancel}
                    </button>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        </>
      ) : null}
      {family.length > 0 ? (
        <>
          <h3 className="mt-8 font-heading font-semibold text-text text-[20px] leading-[1.3]">{CHILD_FAMILY_FILES_WORDS.heading}</h3>
          <p className="mt-2 max-w-[70ch] text-[15px] leading-[1.55] text-muted">{CHILD_FAMILY_FILES_WORDS.hint}</p>
          <ul className="mt-4 divide-y divide-border border-y border-border">
            {family.map((f) => (
              <li key={f.rowId} className="flex flex-wrap items-start gap-x-6 gap-y-2 py-4">
                <div className="min-w-0 flex-1">
                  <p className="text-[18px] leading-[1.4] text-text">{CHILD_FAMILY_FILES_WORDS.line(f.asksFile ?? f.fileName, signedOn(f.givenAt))}</p>
                  {f.noticeTitle ? <p className="mt-1 text-[15px] text-muted">{CHILD_FAMILY_FILES_WORDS.notice(f.noticeTitle)}</p> : null}
                </div>
                <a
                  href={`/api/notices/${f.noticeId}/files/${f.rowId}?school=${schoolId}`}
                  aria-label={`${CHILD_FAMILY_FILES_WORDS.download}: ${f.asksFile ?? f.fileName}`}
                  className={`${QUIET} underline underline-offset-4`}
                >
                  {CHILD_FAMILY_FILES_WORDS.download}
                </a>
              </li>
            ))}
          </ul>
        </>
      ) : null}
      {problem ? (
        <p role="alert" className="mt-3 rounded-md bg-error px-4 py-3 text-[15px] text-on-error">
          {problem}
        </p>
      ) : null}
    </section>
  );
}
