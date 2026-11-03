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
import { useState } from "react";
import { createWorkspaceDocumentFromFormat, type FormatChild } from "@/app/actions/documents";
import Button from "@/components/ui/Button";
import type { CardTermChoice } from "@/lib/documents/card-records";
import type { SchoolFormat } from "@/lib/documents/layouts";
import { COULDNT_REACH, WORKSPACE_WORDS } from "@/lib/documents/words";
import { TextButton } from "../admin/ui/buttons";
import { SelectField, WIDTH } from "../admin/ui/fields";
import ChildSearch from "./ChildSearch";

const words = WORKSPACE_WORDS.fromFormat;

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
          <ChildSearch
            id="format-start-child"
            school={school}
            label={words.child}
            child={child}
            onChange={(c) => {
              setChild(c);
              setError(null);
            }}
            autoFocus
          />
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
