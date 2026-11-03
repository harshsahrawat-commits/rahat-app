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
 *
 * The part is left out when the person may read nothing here (the page
 * decides), so it never says "nothing issued" to someone who simply cannot
 * see the child's documents.
 */

import { useState } from "react";
import { showIssuedDocumentToFamily } from "@/app/actions/issue";
import Button from "@/components/ui/Button";
import type { ChildDocument } from "@/lib/documents/child-documents";
import { CHILD_DOCUMENTS_WORDS as w, ISSUE_WORDS } from "@/lib/documents/words";
import { dayInWords } from "@/lib/school/dates";

const H2 = "font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight";
const QUIET = "inline-flex min-h-[40px] items-center rounded-md px-2 text-[15px] text-muted hover:text-text";

export default function ChildDocuments({
  school,
  schoolId,
  studentId,
  first,
  documents,
  mayIssue,
}: {
  school: string;
  schoolId: string;
  studentId: string;
  first: string;
  documents: ChildDocument[];
  mayIssue: boolean;
}) {
  const [asking, setAsking] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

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
              return (
                <li key={entry.id} className={`flex flex-wrap items-start gap-x-6 gap-y-2 py-4 ${replaced ? "pl-6 sm:pl-10" : ""}`}>
                  <div className="min-w-0 flex-1">
                    <p className={`text-[18px] leading-[1.4] ${replaced ? "text-muted" : "text-text"}`}>
                      {entry.title}
                      {replaced ? <span className="ml-3 rounded-sm border border-border px-1.5 py-0.5 text-[13px] text-muted">{w.replacedTag}</span> : null}
                    </p>
                    <p className="mt-1 text-[15px] text-muted tabular-nums">
                      {w.line(entry.number, dayInWords(entry.issuedOn) ?? entry.issuedOn, entry.issuedByName)}
                    </p>
                    <p className="mt-0.5 text-[15px] text-muted">
                      {[
                        entry.replacedBy ? w.replacedBy(entry.replacedBy) : null,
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
                    {mayIssue && !replaced && entry.sourceDocumentId ? (
                      // A plain link: Next.js 15.5 stalls an in-app move from a long page (#252).
                      <a
                        href={`/${school}/workspace/${entry.sourceDocumentId}?correct=${entry.id}`}
                        className={`${QUIET} underline underline-offset-4`}
                      >
                        {ISSUE_WORDS.correct}
                      </a>
                    ) : null}
                    {mayIssue && !entry.shownToFamily && entry.kind !== "report_card" && asking !== entry.id ? (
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
      {problem ? (
        <p role="alert" className="mt-3 rounded-md bg-error px-4 py-3 text-[15px] text-on-error">
          {problem}
        </p>
      ) : null}
    </section>
  );
}
