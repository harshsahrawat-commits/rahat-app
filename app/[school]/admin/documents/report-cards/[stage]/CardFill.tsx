"use client";

/**
 * A stage's report card filled in for one child, for the admin to look at
 * (the documents' core, pull request 9, part 2; the owner's answer 2a of
 * 3 November 2026: the right-hand page switches between the draft and the
 * same card filled for a chosen child and term).
 *
 * The admin finds a child by name or admission number and picks a term of
 * the current session (the latest term begun with published marks first).
 * The child's records come from app/actions/setup-card-fill.ts, and the page
 * is filled here in the browser (lib/documents/fill.ts), from the page as
 * CardEditor hands it over, unsaved changes included. The filled page is
 * shown read-only and is never saved, issued or sent to the family; a record
 * Rahat doesn't keep yet reads "No record yet", in grey. A read that never
 * comes back (the connection dropped, Rahat redeployed) says so, with Try
 * again, rather than leave "Filling in the card…" on screen.
 *
 * One of the school's other documents ("Show Rahat your document") is filled
 * the same way, asking only for what its page needs (lib/documents/fields.ts,
 * layoutNeeds): a certificate asks for a child and no term, and is filled
 * from the place the child holds today, or their latest (childRecordsFor), so
 * a child who joined mid-session, or a school with no terms set yet, is
 * filled the same way; a page naming no child, such as a circular, is filled
 * with the school's own records straight away.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import RahatEditor, { type EditorHandle } from "@/components/documents/editor/RahatEditor";
import { cardChildSearch, cardRecordsFor, childRecordsFor, schoolRecordsFor, type CardChild } from "@/app/actions/setup-card-fill";
import type { CardTermChoice } from "@/lib/documents/card-records";
import { fillLayout, type CardRecords } from "@/lib/documents/fill";
import type { DocumentFont } from "@/lib/documents/fonts";
import type { HpcStage } from "@/lib/documents/hpc";
import type { LetterheadView } from "@/lib/documents/look";
import { TextButton } from "../../../ui/buttons";
import { SelectField, TextField, WIDTH } from "../../../ui/fields";
import { documentsCopy } from "../../copy";

type Body = Parameters<EditorHandle["setBody"]>[0];

type FillWords = ReturnType<typeof documentsCopy>["cards"]["fill"];
type DocumentFillWords = ReturnType<typeof documentsCopy>["schoolDocuments"]["editor"]["fill"];

type Props = {
  school: string;
  /** The stage's or the document's name, for the page's label. */
  name: string;
  terms: CardTermChoice[];
  firstTerm: string | null;
  /** The page to fill, as it stood when the admin switched to it; `n` changes with each new copy. */
  layout: { body: Body; n: number };
  font: DocumentFont;
  letterhead: LetterheadView;
  /**
   * One of the school's other documents: what its page needs to be filled
   * (a child, a term), and the document's words. A report card leaves it out
   * and always asks for both.
   */
  document?: { needs: { child: boolean; term: boolean }; words: DocumentFillWords };
  /** A report card's stage, whose grades the filled card prints whichever child is chosen (#512). */
  stage?: HpcStage;
  /** Changes whenever the stage's grades are saved, so the card filled beside them is read again and prints the new ones. */
  gradesKey?: string;
};

/** How long the search waits after a key before it asks. */
const SEARCH_AFTER_MS = 300;

export default function CardFill(props: Props) {
  return props.document && !props.document.needs.child ? <SchoolFill {...props} words={props.document.words} /> : <ChildFill {...props} />;
}

/** A page naming no child, filled with the school's own records as it opens. */
function SchoolFill({ school, name, layout, font, letterhead, words }: Props & { words: DocumentFillWords }) {
  const [records, setRecords] = useState<CardRecords | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tries, setTries] = useState(0);
  useEffect(() => {
    let live = true;
    schoolRecordsFor(school).then(
      (answer) => {
        if (!live) return;
        if (answer.ok) setRecords(answer.records);
        else setError(answer.error);
      },
      () => {
        if (live) setError(words.readFailed);
      },
    );
    return () => {
      live = false;
    };
  }, [school, tries, words.readFailed]);
  const filled = useMemo(() => (records ? fillLayout(layout.body, records) : null), [layout.body, records]);

  return (
    <div className="flex flex-col gap-4">
      <p className="max-w-[60ch] text-[15px] leading-[1.5] text-muted">{words.introSchool}</p>
      {error ? (
        <p role="alert" className="flex flex-wrap items-center gap-x-3 text-[15px] text-primary-hover">
          <span>{error}</span>
          {error === words.readFailed ? (
            <TextButton
              type="button"
              onClick={() => {
                setError(null);
                setTries((t) => t + 1);
              }}
            >
              {words.retry}
            </TextButton>
          ) : null}
        </p>
      ) : filled ? (
        <div>
          <p className="mb-3 text-[15px] font-medium text-text">{words.headingSchool}</p>
          <RahatEditor key={layout.n} body={filled} editable={false} font={font} letterhead={letterhead} label={`${name}: ${words.headingSchool}`} />
        </div>
      ) : (
        <p role="status" className="text-[15px] text-muted">
          {words.filling}
        </p>
      )}
    </div>
  );
}

/** A page about a child: the child found by name or admission number, and the term when the page needs one (a term-free page reads the child as they stand today). */
function ChildFill({ school, name, terms, firstTerm, layout, font, letterhead, document, stage, gradesKey = "" }: Props) {
  const words: FillWords = document?.words ?? documentsCopy().cards.fill;
  const askTerm = !document || document.needs.term;
  const [termId, setTermId] = useState(firstTerm ?? terms[0]?.id ?? "");
  const [child, setChild] = useState<CardChild | null>(null);

  // The search: the newest answer only, so a slow early one never replaces a later one.
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<{ q: string; children: CardChild[]; more: boolean } | null>(null);
  const [searchError, setSearchError] = useState<string | null>(null);
  const asked = useRef(0);
  const q = query.trim();
  useEffect(() => {
    if (child || q.length < 2) return;
    const n = ++asked.current;
    const timer = setTimeout(async () => {
      const answer = await cardChildSearch(school, { q }).catch(() => null);
      if (n !== asked.current) return;
      if (answer?.ok) {
        setFound({ q, children: answer.children, more: answer.more });
        setSearchError(null);
      } else setSearchError(answer ? answer.error : words.readFailed);
    }, SEARCH_AFTER_MS);
    return () => clearTimeout(timer);
  }, [school, q, child, words.readFailed]);
  const searching = !child && q.length >= 2 && found?.q !== q && !searchError;

  // The chosen child's records: for the chosen term, or as they stand today when the page needs no term.
  const [records, setRecords] = useState<{ key: string; records: CardRecords } | null>(null);
  const [recordsError, setRecordsError] = useState<{ key: string; error: string } | null>(null);
  // A card's records follow its stage's grades too: saving new ones reads the card again, never showing the old grades meanwhile.
  const wanted = !child ? null : !askTerm ? child.id : termId ? `${child.id}:${termId}:${gradesKey}` : null;
  const fetched = useRef(0);
  // Try again asks once more for the same child and term.
  const [tries, setTries] = useState(0);
  useEffect(() => {
    if (!child || (askTerm && !termId)) return;
    const n = ++fetched.current;
    const key = askTerm ? `${child.id}:${termId}:${gradesKey}` : child.id;
    (askTerm ? cardRecordsFor(school, { studentId: child.id, termId, stage }) : childRecordsFor(school, { studentId: child.id })).then(
      (answer) => {
        if (n !== fetched.current) return;
        if (answer.ok) setRecords({ key, records: answer.records });
        else setRecordsError({ key, error: answer.error });
      },
      () => {
        if (n === fetched.current) setRecordsError({ key, error: words.readFailed });
      },
    );
  }, [school, child, termId, askTerm, tries, words.readFailed, stage, gradesKey]);
  const current = records && records.key === wanted ? records.records : null;
  const failure = recordsError && recordsError.key === wanted && !current ? recordsError.error : null;
  const filling = wanted !== null && !current && !failure;

  const filled = useMemo(() => (current ? fillLayout(layout.body, current) : null), [layout.body, current]);
  const term = terms.find((t) => t.id === termId);

  function choose(c: CardChild) {
    setChild(c);
    setRecordsError(null);
  }

  function another() {
    setChild(null);
    setQuery("");
    setFound(null);
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="max-w-[60ch] text-[15px] leading-[1.5] text-muted">{words.intro}</p>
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
                <TextButton type="button" onClick={another}>
                  {words.otherChild}
                </TextButton>
              </p>
            </div>
          ) : (
            <div className="flex min-w-0 flex-col gap-2">
              <TextField
                id="card-fill-child"
                type="search"
                label={words.child}
                hint={words.childHint}
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setSearchError(null);
                }}
                autoComplete="off"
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
                            onClick={() => choose(c)}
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
            <SelectField id="card-fill-term" label={words.term} value={termId} onChange={(e) => setTermId(e.target.value)} width={WIDTH.name}>
              {terms.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.marks ? t.name : words.termNoMarks(t.name)}
                </option>
              ))}
            </SelectField>
          ) : null}
        </div>
      )}
      {filling ? (
        <p role="status" className="text-[15px] text-muted">
          {words.filling}
        </p>
      ) : null}
      {failure ? (
        <p role="alert" className="flex flex-wrap items-center gap-x-3 text-[15px] text-primary-hover">
          <span>{failure}</span>
          {failure === words.readFailed ? (
            <TextButton
              type="button"
              onClick={() => {
                setRecordsError(null);
                setTries((t) => t + 1);
              }}
            >
              {words.retry}
            </TextButton>
          ) : null}
        </p>
      ) : null}
      {filled && child && (term || !askTerm) ? (
        <div>
          <p className="mb-3 text-[15px] font-medium text-text">{document ? document.words.headingChild(child.name) : words.heading(child.name, term?.name ?? "")}</p>
          <RahatEditor
            // A new page for each child, term and copy of the draft: the editor takes a body only as it opens.
            key={`${wanted}:${layout.n}`}
            body={filled}
            editable={false}
            font={font}
            letterhead={letterhead}
            label={words.pageLabel(name, child.name)}
          />
        </div>
      ) : null}
    </div>
  );
}
