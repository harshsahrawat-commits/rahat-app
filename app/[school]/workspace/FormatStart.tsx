"use client";

/**
 * New document from one of the school's documents that names a child (the
 * owner's answer 2a of 3 November 2026): which child, and which term when
 * the page names a term's records, then Make it. The new document is made
 * on the server, filled in from Rahat's records as the person may see them
 * (app/actions/documents.ts, createWorkspaceDocumentFromFormat), and opens
 * in My documents. A page naming no child is made at once from the list
 * (WorkspaceList.tsx) and never comes here.
 */

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { createWorkspaceDocumentFromFormat, workspaceChildSearch, type FormatChild } from "@/app/actions/documents";
import Button from "@/components/ui/Button";
import type { CardTermChoice } from "@/lib/documents/card-records";
import type { SchoolFormat } from "@/lib/documents/layouts";
import { COULDNT_REACH, WORKSPACE_WORDS } from "@/lib/documents/words";
import { TextButton } from "../admin/ui/buttons";
import { SelectField, TextField, WIDTH } from "../admin/ui/fields";

const words = WORKSPACE_WORDS.fromFormat;

/** How long the search waits after a key before it asks. */
const SEARCH_AFTER_MS = 300;

export default function FormatStart({
  school,
  format,
  terms,
  firstTerm,
  onCancel,
}: {
  school: string;
  format: SchoolFormat;
  terms: CardTermChoice[];
  firstTerm: string | null;
  onCancel: () => void;
}) {
  const router = useRouter();
  const askTerm = format.needs.term;
  const [termId, setTermId] = useState(firstTerm ?? terms[0]?.id ?? "");
  const [child, setChild] = useState<FormatChild | null>(null);
  const [making, setMaking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // The search: the newest answer only, so a slow early one never replaces a later one.
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<{ q: string; children: FormatChild[]; more: boolean } | null>(null);
  const [searchError, setSearchError] = useState<string | null>(null);
  const asked = useRef(0);
  const q = query.trim();
  useEffect(() => {
    if (child || q.length < 2) return;
    const n = ++asked.current;
    const timer = setTimeout(async () => {
      const answer = await workspaceChildSearch(school, { q }).catch(() => null);
      if (n !== asked.current) return;
      if (answer?.ok) {
        setFound({ q, children: answer.children, more: answer.more });
        setSearchError(null);
      } else setSearchError(answer ? answer.error : COULDNT_REACH);
    }, SEARCH_AFTER_MS);
    return () => clearTimeout(timer);
  }, [school, q, child]);
  const searching = !child && q.length >= 2 && found?.q !== q && !searchError;

  async function make() {
    if (!child || (askTerm && !termId)) return;
    setMaking(true);
    setError(null);
    const made = await createWorkspaceDocumentFromFormat(school, { layoutId: format.id, studentId: child.id, termId: askTerm ? termId : null }).catch(() => null);
    if (made?.ok) {
      router.push(`/${school}/workspace/${made.value}`);
      return;
    }
    setMaking(false);
    setError(made ? made.error : COULDNT_REACH);
  }

  return (
    <section aria-labelledby="format-start-title" className="mt-4 flex flex-col gap-4 rounded-md border border-edge bg-bg p-5">
      <div>
        <h3 id="format-start-title" className="text-[17px] font-semibold text-text">
          {askTerm ? words.headingTerm(format.name) : words.heading(format.name)}
        </h3>
        <p className="mt-1 max-w-[70ch] text-[15px] leading-[1.5] text-muted">{words.intro}</p>
      </div>
      {askTerm && terms.length === 0 ? (
        <p className="text-[15px] leading-[1.5] text-text">{words.noTerms}</p>
      ) : (
        <div className="flex flex-wrap items-start gap-x-6 gap-y-4">
          {child ? (
            <div className="flex min-w-0 flex-col gap-1.5">
              <span className="text-[15px] font-medium text-text">{words.child}</span>
              <p className="flex min-h-[44px] flex-wrap items-center gap-x-3 text-[18px] text-text">
                <span>
                  {child.name}, {child.where}
                </span>
                <TextButton
                  type="button"
                  onClick={() => {
                    setChild(null);
                    setQuery("");
                    setFound(null);
                    setError(null);
                  }}
                >
                  {words.otherChild}
                </TextButton>
              </p>
            </div>
          ) : (
            <div className="flex min-w-0 flex-col gap-2">
              <TextField
                id="format-start-child"
                type="search"
                label={words.child}
                hint={words.childHint}
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setSearchError(null);
                }}
                autoComplete="off"
                autoFocus
                error={searchError}
              />
              {searching ? (
                <p role="status" className="text-[15px] text-muted">
                  {words.searching}
                </p>
              ) : found && found.q === q && q.length >= 2 ? (
                found.children.length === 0 ? (
                  <p role="status" className="text-[15px] text-muted">
                    {words.noMatch}
                  </p>
                ) : (
                  <>
                    <ul className={`flex flex-col divide-y divide-divider rounded-md border border-edge ${WIDTH.name}`}>
                      {found.children.map((c) => (
                        <li key={c.id}>
                          <button
                            type="button"
                            onClick={() => {
                              setChild(c);
                              setError(null);
                            }}
                            className="flex min-h-[44px] w-full flex-col items-start px-3 py-2 text-left hover:bg-primary-tint focus-visible:outline-2 focus-visible:outline-primary focus-visible:-outline-offset-2"
                          >
                            <span className="text-[16px] font-medium text-text">{c.name}</span>
                            <span className="text-[14px] text-muted">
                              {c.where}
                              {c.admissionNo ? ` · ${c.admissionNo}` : ""}
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                    {found.more ? <p className="text-[14px] text-muted">{words.more}</p> : null}
                  </>
                )
              ) : null}
            </div>
          )}
          {askTerm ? (
            <SelectField id="format-start-term" label={words.term} value={termId} onChange={(e) => setTermId(e.target.value)} width={WIDTH.name}>
              {terms.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.marks ? t.name : words.termNoMarks(t.name)}
                </option>
              ))}
            </SelectField>
          ) : null}
        </div>
      )}
      {error ? (
        <p role="alert" className="rounded-md bg-error px-4 py-3 text-[15px] text-on-error">
          {error}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" onClick={() => void make()} busy={making} disabled={!child || (askTerm && !termId)}>
          {words.make}
        </Button>
        <TextButton type="button" onClick={onCancel}>
          {words.cancel}
        </TextButton>
      </div>
    </section>
  );
}
