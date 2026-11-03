"use client";

/**
 * Choosing one child by name or admission number, for a document about a
 * child: New document from one of the school's documents (FormatStart.tsx)
 * and Issue (IssuePanel.tsx; the documents' core, pull request 10). The
 * search is the staff one (workspaceChildSearch), which lists every child of
 * the school, as the Students page does; what a person may see about the
 * child is decided when the document is filled.
 *
 * Only the newest answer is shown, so a slow early one never replaces a
 * later one.
 */

import { useEffect, useRef, useState } from "react";
import { workspaceChildSearch, type FormatChild } from "@/app/actions/documents";
import { COULDNT_REACH, WORKSPACE_WORDS } from "@/lib/documents/words";
import { TextButton } from "../admin/ui/buttons";
import { TextField, WIDTH } from "../admin/ui/fields";

const words = WORKSPACE_WORDS.fromFormat;

/** How long the search waits after a key before it asks. */
const SEARCH_AFTER_MS = 300;

export default function ChildSearch({
  id,
  school,
  label,
  hint,
  child,
  onChange,
  autoFocus = false,
}: {
  id: string;
  school: string;
  label: string;
  hint?: string;
  child: FormatChild | null;
  onChange: (child: FormatChild | null) => void;
  autoFocus?: boolean;
}) {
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

  if (child) {
    return (
      <div className="flex min-w-0 flex-col gap-1.5">
        <span className="text-[15px] font-medium text-text">{label}</span>
        <p className="flex min-h-[44px] flex-wrap items-center gap-x-3 text-[18px] text-text">
          <span>
            {child.name}, {child.where}
          </span>
          <TextButton
            type="button"
            onClick={() => {
              onChange(null);
              setQuery("");
              setFound(null);
            }}
          >
            {words.otherChild}
          </TextButton>
        </p>
      </div>
    );
  }

  return (
    <div className="flex min-w-0 flex-col gap-2">
      <TextField
        id={id}
        type="search"
        label={label}
        hint={hint ?? words.childHint}
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setSearchError(null);
        }}
        autoComplete="off"
        autoFocus={autoFocus}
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
                    onClick={() => onChange(c)}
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
  );
}
