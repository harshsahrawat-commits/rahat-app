"use client";

/**
 * A school's notes and documents, newest first, on its case file
 * (docs/adapting-plan.md, section 5.1): each source kept whole, with its day
 * and who it came from, a note's words as they were saved and a document's
 * or a photo's files to open. A member of the Rahat team gives one a title
 * that says what it is, and removes one added by mistake: it is kept and
 * marked, never deleted, and can be put back. Under a document or a photo
 * sits what Rahat has read in it so far, a line for each reading in use
 * and one for its findings (A5), and the way to its own page, where it is
 * read and checked (pull request A3).
 */

import Link from "next/link";
import { useState } from "react";
import { markCaseSourceRemoved, renameCaseSource } from "@/app/actions/case-file";
import { PrimaryButton, SecondaryButton, TextButton } from "@/app/[school]/admin/ui/buttons";
import { TextField } from "@/app/[school]/admin/ui/fields";
import Parts from "@/app/[school]/admin/ui/Parts";
import { REMOVED_WHY_MAX, SOURCE_TITLE_MAX } from "@/lib/adapting/case-entry";
import { CASE_COPY, type SourceView } from "./case-view";
import { READ_COPY } from "./reading-copy";
import { useCaseAction } from "./useCaseAction";

const words = CASE_COPY.sources;

function Files({ source }: { source: SourceView }) {
  if (source.files.length === 0) return null;
  return (
    <ul className="mt-2 flex flex-col gap-1">
      {source.files.map((f, i) => (
        <li key={f.id} className="flex flex-wrap items-baseline gap-x-3 text-[15px] leading-[1.5]">
          <a
            href={f.href}
            target="_blank"
            rel="noreferrer"
            aria-label={words.openAria(f.name)}
            className="font-medium text-text underline decoration-muted/40 decoration-1 underline-offset-4 [overflow-wrap:anywhere] hover:decoration-muted"
          >
            {source.files.length > 1 ? `${words.part(i + 1)}: ${f.name}` : f.name}
          </a>
          <span className="text-muted">{f.size}</span>
        </li>
      ))}
    </ul>
  );
}

/**
 * A reading in use, as the list says it: "Year planner for 2026-27: 42 days,
 * 5 to look at", with whether it was checked against the file; or what was
 * found in it ("Findings: 23, 4 to look at"), which says itself what is
 * left to look at (checked null).
 */
export type ReadLine = { line: string; checked: boolean | null };

/** What Rahat has read in a document or a photo, and the way to the page where it is read and checked. */
function WhatRahatRead({ slug, source, read }: { slug: string; source: SourceView; read: readonly ReadLine[] }) {
  const w = READ_COPY;
  return (
    <div className="mt-2 text-[15px] leading-[1.5]">
      {read.length === 0 ? (
        <p className="text-muted">{w.list.notRead}</p>
      ) : (
        <ul className="flex flex-col gap-0.5">
          {read.map((r, i) => (
            <li key={i} className="text-text [overflow-wrap:anywhere]">
              {r.line}
              {r.checked !== null ? <span className="text-muted">{`, ${r.checked ? w.list.checked : w.list.notChecked}`}</span> : null}
            </li>
          ))}
        </ul>
      )}
      <Link
        href={`/team/${slug}/sources/${source.id}`}
        aria-label={w.list.linkAria(source.title)}
        className="inline-flex min-h-[44px] items-center font-medium text-text underline decoration-muted/40 decoration-1 underline-offset-4 hover:decoration-muted"
      >
        {w.list.link}
      </Link>
    </div>
  );
}

function SourceItem({ slug, source, read }: { slug: string; source: SourceView; read: readonly ReadLine[] | null }) {
  const [renaming, setRenaming] = useState(false);
  const [title, setTitle] = useState(source.savedTitle);
  const [asking, setAsking] = useState(false);
  const [why, setWhy] = useState("");
  const { pending, at, rest, run } = useCaseAction();

  return (
    <li className="border-b border-border py-5">
      <p className="text-[15px] leading-[1.5] text-muted">
        <Parts parts={[source.kind, source.day, source.from]} />
      </p>
      {renaming ? (
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            if (pending) return;
            run(() => renameCaseSource(slug, { sourceId: source.id, title }), { onDone: () => setRenaming(false) });
          }}
          className="mt-2 flex flex-wrap items-end gap-3"
        >
          <TextField
            id={`source-${source.id}-title`}
            label={words.renameLabel}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            error={at("title")}
            maxLength={SOURCE_TITLE_MAX}
            readOnly={pending}
            autoComplete="off"
            frameClassName="min-w-[16rem] flex-1"
            width="w-full"
          />
          <PrimaryButton type="submit" busy={pending}>
            {pending ? words.saving : words.save}
          </PrimaryButton>
          <SecondaryButton
            type="button"
            busy={pending}
            onClick={() => {
              setTitle(source.savedTitle);
              setRenaming(false);
            }}
          >
            {words.cancel}
          </SecondaryButton>
        </form>
      ) : (
        <h3 className="mt-1 text-[18px] font-medium leading-[1.45] text-text [overflow-wrap:anywhere]">{source.title}</h3>
      )}
      {source.body !== null ? (
        <p className="mt-2 max-h-[22rem] max-w-[80ch] overflow-y-auto whitespace-pre-wrap text-[18px] leading-[1.55] text-text [overflow-wrap:anywhere]">{source.body}</p>
      ) : null}
      <Files source={source} />
      {read ? <WhatRahatRead slug={slug} source={source} read={read} /> : null}
      {renaming ? null : asking ? (
        <div
          role="group"
          aria-labelledby={`source-${source.id}-ask`}
          onKeyDown={(e) => {
            if (e.key === "Escape" && !pending) setAsking(false);
          }}
          className="mt-3 flex max-w-[44rem] flex-col gap-3 rounded-md border border-edge bg-bg p-3 sm:p-4"
        >
          <p id={`source-${source.id}-ask`} className="text-[15px] leading-[1.5] text-text">
            {words.removeQuestion}
          </p>
          <TextField
            id={`source-${source.id}-why`}
            label={words.removeWhy}
            optional={words.optional}
            value={why}
            onChange={(e) => setWhy(e.target.value)}
            error={at("why")}
            maxLength={REMOVED_WHY_MAX}
            readOnly={pending}
            autoComplete="off"
            autoFocus
            width="w-full"
          />
          <div className="flex flex-wrap items-center gap-2">
            <SecondaryButton type="button" busy={pending} onClick={() => setAsking(false)}>
              {words.cancel}
            </SecondaryButton>
            {/* delete-confirm-allow: the source is kept on the page and put back with one press. */}
            <PrimaryButton type="button" busy={pending} onClick={() => run(() => markCaseSourceRemoved(slug, { sourceId: source.id, removed: true, why }))}>
              {pending ? words.removing : words.removeConfirm}
            </PrimaryButton>
          </div>
        </div>
      ) : (
        <div className="mt-1 flex flex-wrap items-start gap-x-5 gap-y-1">
          <TextButton type="button" aria-label={words.renameAria(source.title)} onClick={() => setRenaming(true)}>
            {words.rename}
          </TextButton>
          {/* delete-confirm-allow: opens the question above; the source is kept and put back with one press. */}
          <TextButton type="button" aria-label={words.removeAria(source.title)} onClick={() => setAsking(true)}>
            {words.remove}
          </TextButton>
        </div>
      )}
      {rest ? (
        <p role="alert" className="mt-1 text-[15px] text-primary-hover">
          {rest}
        </p>
      ) : null}
    </li>
  );
}

/** A source marked removed: kept, shown small, and put back with one press. */
function RemovedSource({ slug, source }: { slug: string; source: SourceView }) {
  const { pending, rest, run } = useCaseAction();
  return (
    <li className="border-b border-border py-3 text-[15px] leading-[1.5] text-muted">
      <p className="[overflow-wrap:anywhere]">
        <Parts parts={[source.kind, source.title, source.day, source.from]} />
      </p>
      <p className="[overflow-wrap:anywhere]">
        <Parts parts={[source.removedWords ?? "", ...(source.removedWhy ? [source.removedWhy] : [])]} />
      </p>
      <Files source={source} />
      <TextButton
        type="button"
        busy={pending}
        aria-label={words.putBackAria(source.title)}
        onClick={() => run(() => markCaseSourceRemoved(slug, { sourceId: source.id, removed: false }))}
      >
        {words.putBack}
      </TextButton>
      {rest ? (
        <p role="alert" className="text-primary-hover">
          {rest}
        </p>
      ) : null}
    </li>
  );
}

export default function SourceList({
  slug,
  kept,
  removed,
  cut,
  read,
}: {
  slug: string;
  kept: SourceView[];
  removed: SourceView[];
  cut: string | null;
  /** By source: the readings in use of each document and photo. A note has no entry. */
  read: Readonly<Record<string, readonly ReadLine[]>>;
}) {
  return (
    <>
      {kept.length === 0 ? (
        <p className="mt-8 text-[18px] leading-[1.55] text-text">{words.empty}</p>
      ) : (
        <ul aria-label={words.listLabel} className="mt-8 border-t border-border">
          {kept.map((s) => (
            <SourceItem key={s.id} slug={slug} source={s} read={read[s.id] ?? null} />
          ))}
        </ul>
      )}
      {cut ? <p className="mt-4 text-[15px] text-muted">{cut}</p> : null}
      {removed.length > 0 ? (
        <>
          <h3 className="mt-10 text-[15px] font-medium text-muted">{words.removedTitle}</h3>
          <ul className="mt-1 border-t border-border">
            {removed.map((s) => (
              <RemovedSource key={s.id} slug={slug} source={s} />
            ))}
          </ul>
        </>
      ) : null}
    </>
  );
}
