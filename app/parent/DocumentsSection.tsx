"use client";

import { useEffect, useState } from "react";
import { documentPdfHref, fetchDocuments } from "./parent-api";
import { correctionLine, documentLine, type ChildDocuments } from "./documents-view";
import type { Loaded } from "./parent-view";
import { PARENT_COPY } from "./copy";
import { PROSE } from "@/lib/page-frame";

const COPY = PARENT_COPY.documents;

/**
 * A child's documents on their page (the documents' core, pull request 10,
 * part c): what the school issued for the child and showed the family, the
 * newest first, each with Download the PDF, exactly as the school printed it.
 * A corrected document keeps its earlier copy right below it, set in and
 * marked Replaced (the owner's answer of 3 November 2026). What shows is
 * decided in documents-view.ts; this component fetches and draws.
 */
export default function DocumentsSection({ studentId, childName }: { studentId: string; childName: string }) {
  const [result, setResult] = useState<Loaded<ChildDocuments> | null>(null);

  useEffect(() => {
    let live = true;
    setResult(null);
    void fetchDocuments(studentId).then((next) => {
      if (live) setResult(next);
    });
    return () => {
      live = false;
    };
  }, [studentId]);

  return (
    // "documents" is where an item about a new or corrected document opens.
    <section id="documents" aria-labelledby="documents-heading" className="scroll-mt-6">
      <h2 id="documents-heading" className="font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight">
        {COPY.heading}
      </h2>

      {result === null ? (
        <p role="status" aria-live="polite" className="mt-5 text-muted text-[18px]">
          {PARENT_COPY.loading}
        </p>
      ) : !result.ok ? (
        // The endpoint's own words, unrewritten.
        <p className="mt-5 text-muted text-[18px] leading-[1.6]">{result.error}</p>
      ) : result.value.documents.length === 0 ? (
        <p className={`mt-5 text-text text-[18px] leading-[1.6] ${PROSE}`}>{COPY.none(childName)}</p>
      ) : (
        <>
          <p className={`mt-2 text-muted text-[15px] leading-[1.55] ${PROSE}`}>{COPY.hint}</p>
          <ul className="mt-5 divide-y divide-border border-y border-border">
            {result.value.documents.map((doc) => {
              const replaced = doc.replacedBy !== null;
              const correction = correctionLine(doc);
              return (
                <li key={doc.id} className={`flex flex-wrap items-center gap-x-6 gap-y-2 py-4 ${replaced ? "pl-6 sm:pl-10" : ""}`}>
                  <div className="min-w-0 flex-1">
                    <p className={`text-[18px] leading-[1.4] ${replaced ? "text-muted" : "text-text"}`}>
                      {doc.title}
                      {replaced ? <span className="ml-3 rounded-sm border border-border px-1.5 py-0.5 text-[13px] text-muted">{COPY.replacedTag}</span> : null}
                    </p>
                    <p className="mt-1 text-muted text-[15px] tabular-nums">{documentLine(doc)}</p>
                    {correction ? <p className="mt-0.5 text-muted text-[15px]">{correction}</p> : null}
                  </div>
                  <a
                    href={documentPdfHref(studentId, doc.id)}
                    className="inline-flex min-h-[44px] items-center text-[16px] text-primary underline underline-offset-4 decoration-primary/40 hover:decoration-primary"
                  >
                    {COPY.download}
                  </a>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}
