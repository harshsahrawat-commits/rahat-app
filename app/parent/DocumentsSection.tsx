"use client";

import { useEffect, useState } from "react";
import { documentPdfHref, fetchDocuments, fetchTransferPackage, paperSlipHref, signedCopyHref } from "./parent-api";
import { answersLine, correctionLine, documentLine, signedLine, type ChildDocuments, type SignedCopyRow } from "./documents-view";
import type { Loaded } from "./parent-view";
import { PARENT_COPY } from "./copy";
import { PROSE } from "@/lib/page-frame";
import { FAMILY_SIGNING_SCREEN_WORDS } from "@/lib/documents/words";
import { familyPackage, TRANSFER_WORDS, type PackageRow } from "@/lib/leaving/transfer-package";

const COPY = PARENT_COPY.documents;
const SIGNED = FAMILY_SIGNING_SCREEN_WORDS;
const LINK = "inline-flex min-h-[44px] items-center text-[16px] text-primary underline underline-offset-4 decoration-primary/40 hover:decoration-primary";

/**
 * A child's documents on their page (the documents' core, pull request 10,
 * part c): what the school issued for the child and showed the family, the
 * newest first, each with Download the PDF, exactly as the school printed it.
 * A corrected document keeps its earlier copy right below it, set in and
 * marked Replaced (the owner's answer of 3 November 2026). Below them, the
 * forms the family signed for the child, each finished signed copy with the
 * answers given (the signing tail's S4b). What shows is decided in
 * documents-view.ts; this component fetches and draws.
 *
 * For a leaving child, the school transfer package comes first (L8c of
 * docs/leaving-plan.md, Part 7): "Aarav's school transfer package: 3 of 4
 * ready", and "Download package", which fetches the ready
 * documents the family sees below and joins them into one PDF in the browser,
 * as the report cards' "Download all" does
 * (lib/documents/print/join.ts). Each document still downloads on its own.
 */
export default function DocumentsSection({ studentId, childName }: { studentId: string; childName: string }) {
  const [result, setResult] = useState<Loaded<ChildDocuments> | null>(null);
  const [parts, setParts] = useState<PackageRow[]>([]);

  useEffect(() => {
    let live = true;
    setResult(null);
    setParts([]);
    void fetchDocuments(studentId).then((next) => {
      if (live) setResult(next);
    });
    // The package is extra: a failed read leaves the documents as they are, without it.
    void fetchTransferPackage(studentId).then((next) => {
      if (live && next.ok) setParts(next.value);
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
      ) : result.value.documents.length === 0 && result.value.signed.length === 0 ? (
        <>
          <FamilyPackage key={studentId} studentId={studentId} childName={childName} parts={parts} documents={result.value.documents} />
          <p className={`mt-5 text-text text-[18px] leading-[1.6] ${PROSE}`}>{COPY.none(childName)}</p>
        </>
      ) : (
        <>
          <FamilyPackage key={studentId} studentId={studentId} childName={childName} parts={parts} documents={result.value.documents} />
          {result.value.documents.length === 0 ? null : (
            <>
              <p className={`mt-2 text-muted text-[15px] leading-[1.55] ${PROSE}`}>{COPY.hint}</p>
              <ul className="mt-5 divide-y divide-border border-y border-border">
                {result.value.documents.map((doc) => {
                  const replaced = doc.replacedBy !== null;
                  const muted = replaced || !doc.stands;
                  const correction = correctionLine(doc);
                  return (
                    <li key={doc.id} className={`flex flex-wrap items-center gap-x-6 gap-y-2 py-4 ${replaced ? "pl-6 sm:pl-10" : ""}`}>
                      <div className="min-w-0 flex-1">
                        <p className={`text-[18px] leading-[1.4] ${muted ? "text-muted" : "text-text"}`}>
                          {doc.title}
                          {replaced ? <span className="ml-3 rounded-sm border border-border px-1.5 py-0.5 text-[13px] text-muted">{COPY.replacedTag}</span> : null}
                        </p>
                        <p className="mt-1 text-muted text-[15px] tabular-nums">{documentLine(doc)}</p>
                        {correction ? <p className="mt-0.5 text-muted text-[15px]">{correction}</p> : null}
                      </div>
                      <a href={documentPdfHref(studentId, doc.id)} className={LINK}>
                        {COPY.download}
                      </a>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
          {result.value.signed.length === 0 ? null : <SignedForms studentId={studentId} signed={result.value.signed} />}
        </>
      )}
    </section>
  );
}

/**
 * One document's PDF for the package. The download route allows 30 a minute per person, so a long package (a
 * child here since Class 1 has many report cards) or a second press can meet its "Too many at once": then it waits
 * the Retry-After the route gives, up to a minute, and asks again, up to three times, rather than fail the whole join.
 */
async function fetchDocument(href: string, nth: number): Promise<ArrayBuffer> {
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(href, { cache: "no-store", credentials: "same-origin" });
    if (res.ok) return res.arrayBuffer();
    if (res.status !== 429 || attempt === 3) throw new Error(`document ${nth}: ${res.status}`);
    const wait = Math.min(60, Math.max(1, Number(res.headers.get("Retry-After")) || 5));
    await new Promise((resolve) => setTimeout(resolve, wait * 1000));
  }
}

/** Saves the bytes as a file with this name, as a download would. */
function save(bytes: Uint8Array, name: string) {
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "application/pdf" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // The browser has taken the file once the click is handled.
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** A leaving child's school transfer package: the line, and its ready documents joined into one download. */
function FamilyPackage({
  studentId,
  childName,
  parts,
  documents,
}: {
  studentId: string;
  childName: string;
  parts: readonly PackageRow[];
  documents: ChildDocuments["documents"];
}) {
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const shown = familyPackage(childName, parts, documents);
  if (!shown) return null;
  const words = TRANSFER_WORDS.family;
  const ids = shown.ids;

  async function download() {
    if (status !== null || ids.length === 0) return;
    setError(null);
    try {
      const files: ArrayBuffer[] = [];
      for (const id of ids) {
        setStatus(words.joining(files.length, ids.length));
        files.push(await fetchDocument(documentPdfHref(studentId, id), files.length + 1));
      }
      const title = words.fileName(childName);
      const { joinPdfs } = await import("@/lib/documents/print/join");
      save(await joinPdfs(files, title), `${title.replace(/[\\/:*?"<>|]/g, "-")}.pdf`);
    } catch (err) {
      console.error("[parent/documents] joining the transfer package failed:", err);
      setError(words.failed);
    } finally {
      setStatus(null);
    }
  }

  return (
    <div className="mt-5 flex flex-col gap-3 rounded-md border border-border p-4">
      <h3 className="font-heading font-semibold text-text text-[20px] leading-[1.25]">{TRANSFER_WORDS.heading}</h3>
      <p className="text-[18px] leading-[1.4] text-text">{shown.line}</p>
      {ids.length > 0 ? (
        <div>
          <button type="button" onClick={() => void download()} disabled={status !== null} className={LINK}>
            {status ?? words.download}
          </button>
        </div>
      ) : null}
      {error ? (
        <p role="alert" className="text-[15px] text-error">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/** The forms the family signed for the child: each finished copy, its answers, and its download. */
function SignedForms({ studentId, signed }: { studentId: string; signed: readonly SignedCopyRow[] }) {
  return (
    <div className="mt-8">
      <h3 className="font-heading font-semibold text-text text-[20px] leading-[1.25]">{SIGNED.signedHeading}</h3>
      <p className={`mt-2 text-muted text-[15px] leading-[1.55] ${PROSE}`}>{SIGNED.signedHint}</p>
      <ul className="mt-4 divide-y divide-border border-y border-border">
        {signed.map((copy) => {
          const answers = answersLine(copy);
          return (
            <li key={copy.id} className="flex flex-wrap items-center gap-x-6 gap-y-2 py-4">
              <div className="min-w-0 flex-1">
                <p className="text-[18px] leading-[1.4] text-text">{copy.title}</p>
                <p className="mt-1 text-muted text-[15px] tabular-nums">{signedLine(copy)}</p>
                {answers ? <p className="mt-0.5 text-muted text-[15px]">{answers}</p> : null}
              </div>
              {copy.paper ? (
                // The photo of the slip signed in ink, as the school recorded it (a80).
                <a href={paperSlipHref(studentId, copy.id)} className={LINK}>
                  {SIGNED.downloadPhoto}
                </a>
              ) : (
                <a href={signedCopyHref(studentId, copy.id)} className={LINK}>
                  {SIGNED.downloadCopy}
                </a>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
