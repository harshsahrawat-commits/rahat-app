"use client";

/**
 * The welcome guide's set-up page (docs/admissions.md, step 10), for the
 * school's admin: the four parts of plain text, with how parents see them
 * beside, and each Class's book list.
 *
 * Saving the text asks saveWelcomeGuide. A book list is uploaded in three
 * moves: bookListUploadLinks makes one-time links (after checking the files
 * and the Class), the browser sends each page straight to the private bucket,
 * and recordBookList records what arrived. The actions revalidate the school's
 * pages, so the page redraws with the change (useSetupAction).
 */

import { useState } from "react";
import { PrimaryButton, SecondaryButton } from "@/app/[school]/admin/ui/buttons";
import { FormMessage, TextAreaField } from "@/app/[school]/admin/ui/fields";
import { useSetupAction } from "@/app/[school]/admin/ui/useSetupAction";
import { bookListUploadLinks, recordBookList, saveWelcomeGuide } from "@/app/actions/setup-welcome-guide";
import { ACCEPT, GUIDE_BUCKET, GUIDE_PARTS, PART_LIMIT, isWritten, pagesProblem, type GuideText } from "@/lib/school/welcome-guide-rules";
import { createClient } from "@/lib/supabase/client";
import type { Terms } from "@/lib/terms";
import { welcomeGuideCopy } from "./copy";

const H2 = "font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight";
const PANEL = "rounded-md border border-border bg-surface p-5 sm:p-6 flex flex-col gap-5 min-w-0";

export type GuideList = { uploadedWords: string; pages: { n: number; url: string | null }[] };
export type GuideClass = { id: string; name: string; current: GuideList | null; earlier: GuideList[] };

export default function WelcomeGuideManager({
  school,
  terms,
  guide,
  lastSaved,
  classes,
}: {
  school: string;
  terms: Terms;
  guide: GuideText;
  lastSaved: string | null;
  classes: GuideClass[];
}) {
  const copy = welcomeGuideCopy(terms);
  const [text, setText] = useState<GuideText>(guide);
  const save = useSetupAction();

  return (
    <div className="mt-8 flex flex-col gap-10">
      <div className="grid gap-6 xl:grid-cols-2">
        <form
          noValidate
          className={PANEL}
          onSubmit={(e) => {
            e.preventDefault();
            save.run(() => saveWelcomeGuide(school, text), { doneMessage: copy.saved });
          }}
        >
          <h2 className={H2}>{copy.textHeading}</h2>
          {GUIDE_PARTS.map((part) => (
            <div key={part} className="flex flex-col gap-1">
              <TextAreaField
                id={`guide-${part}`}
                label={copy.parts[part].label}
                hint={copy.parts[part].hint}
                value={text[part]}
                onChange={(e) => setText((all) => ({ ...all, [part]: e.target.value }))}
                maxLength={PART_LIMIT}
                rows={4}
                readOnly={save.pending}
                width="w-full"
              />
              <p className="text-[15px] text-muted tabular-nums">{copy.count(text[part].length, PART_LIMIT)}</p>
            </div>
          ))}
          <div className="flex flex-wrap items-center gap-4">
            <PrimaryButton type="submit" busy={save.pending}>
              {save.pending ? copy.saving : copy.save}
            </PrimaryButton>
            <FormMessage error={save.error} done={save.done} />
          </div>
          {lastSaved ? <p className="text-[15px] text-muted">{copy.lastSaved(lastSaved)}</p> : null}
        </form>

        <section aria-labelledby="guide-preview" className={PANEL}>
          <div className="flex flex-col gap-1">
            <h2 id="guide-preview" className={H2}>
              {copy.preview.heading}
            </h2>
            <p className="text-[15px] leading-[1.5] text-muted">{copy.preview.intro}</p>
          </div>
          {GUIDE_PARTS.some((p) => isWritten(text[p])) ? (
            GUIDE_PARTS.map((part) => (
              <div key={part} className="flex flex-col gap-1">
                <h3 className="font-heading font-semibold text-[22px] leading-[1.3] text-text">{copy.parts[part].label}</h3>
                {isWritten(text[part]) ? (
                  <p className="whitespace-pre-line text-[15px] leading-[1.6] text-text [overflow-wrap:anywhere]">{text[part].trim()}</p>
                ) : (
                  <p className="text-[15px] text-muted">{copy.preview.notWritten}</p>
                )}
              </div>
            ))
          ) : (
            <p className="text-[15px] text-muted">{copy.preview.nothing}</p>
          )}
        </section>
      </div>

      <section aria-labelledby="book-lists" className={PANEL}>
        <div className="flex flex-col gap-1">
          <h2 id="book-lists" className={H2}>
            {copy.listsHeading}
          </h2>
          <p className="max-w-[80ch] text-[15px] leading-[1.5] text-muted">{copy.listsIntro}</p>
        </div>
        {classes.length === 0 ? (
          <p className="text-[15px] text-muted">{copy.noClasses}</p>
        ) : (
          <ul className="flex flex-col divide-y divide-border border-y border-border">
            {classes.map((c) => (
              <BookListRow key={c.id} school={school} klass={c} copy={copy} />
            ))}
          </ul>
        )}
        {classes.some((c) => c.current) ? <p className="text-[15px] text-muted">{allLinked(classes) ? copy.linksNote : copy.couldntOpen}</p> : null}
      </section>
    </div>
  );
}

function PageLinks({ list, copy }: { list: GuideList; copy: ReturnType<typeof welcomeGuideCopy> }) {
  return (
    <span className="flex flex-wrap gap-x-4 gap-y-1">
      {list.pages.map((p) =>
        p.url ? (
          <a key={p.n} href={p.url} target="_blank" rel="noreferrer" className="underline underline-offset-4 decoration-muted/60 hover:decoration-text">
            {copy.open(p.n, list.pages.length)}
          </a>
        ) : null,
      )}
    </span>
  );
}

function BookListRow({ school, klass, copy }: { school: string; klass: GuideClass; copy: ReturnType<typeof welcomeGuideCopy> }) {
  const action = useSetupAction();
  const [open, setOpen] = useState(false);
  const [files, setFiles] = useState<File[]>([]);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);

  function upload() {
    const problem = pagesProblem(files.map((f) => ({ type: f.type, size: f.size })));
    if (problem) {
      action.setError(copy.errors[problem]);
      return;
    }
    action.run(
      async () => {
        const start = await bookListUploadLinks(school, { classLevelId: klass.id, files: files.map((f) => ({ type: f.type, size: f.size })) });
        if (!start.ok) return start;
        const storage = createClient().storage.from(GUIDE_BUCKET);
        setProgress({ done: 0, total: start.links.length });
        for (const [i, link] of start.links.entries()) {
          const file = files[i]!;
          try {
            const { error } = await storage.uploadToSignedUrl(link.path, link.token, file, { contentType: file.type });
            if (error && !/exists/i.test(error.message)) throw error;
          } catch {
            setProgress(null);
            return { ok: false as const, error: copy.errors.uploadFailed };
          }
          setProgress({ done: i + 1, total: start.links.length });
        }
        const recorded = await recordBookList(school, { classLevelId: klass.id, listId: start.listId });
        setProgress(null);
        return recorded;
      },
      {
        doneMessage: copy.uploaded(klass.name),
        onDone: () => {
          setOpen(false);
          setFiles([]);
        },
      },
    );
  }

  return (
    <li className="flex flex-col gap-3 py-4">
      <div className="flex flex-wrap items-start justify-between gap-x-10 gap-y-3">
        <div className="flex min-w-0 flex-col gap-1">
          <p className="text-[18px] font-medium text-text">{klass.name}</p>
          {klass.current ? (
            <p className="flex flex-wrap gap-x-4 gap-y-1 text-[15px] text-text">
              <span>{copy.current(klass.current.pages.length, klass.current.uploadedWords)}</span>
              <PageLinks list={klass.current} copy={copy} />
            </p>
          ) : (
            <p className="text-[15px] text-muted">{copy.noList}</p>
          )}
          {klass.earlier.length > 0 ? (
            <details className="text-[15px] text-muted">
              <summary className="cursor-pointer">{copy.earlier(klass.earlier.length)}</summary>
              <ul className="mt-2 flex flex-col gap-1">
                {klass.earlier.map((l, i) => (
                  <li key={i} className="flex flex-wrap gap-x-4">
                    <span>{copy.earlierList(l.uploadedWords, l.pages.length)}</span>
                    <PageLinks list={l} copy={copy} />
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
        </div>
        {open ? null : (
          <SecondaryButton
            type="button"
            busy={action.pending}
            onClick={() => {
              setOpen(true);
              action.setError(null);
            }}
          >
            {klass.current ? copy.uploadNew : copy.upload}
          </SecondaryButton>
        )}
      </div>
      {open ? (
        <div className="flex flex-col gap-3 rounded-md border border-border bg-bg p-4">
          <label className="flex flex-col gap-1 text-[15px] font-medium text-text" htmlFor={`book-list-${klass.id}`}>
            {copy.choose}
            <span className="text-[15px] font-normal text-muted">{copy.chooseHint}</span>
          </label>
          <input
            id={`book-list-${klass.id}`}
            aria-label={copy.chooseAria(klass.name)}
            type="file"
            accept={ACCEPT}
            multiple
            disabled={action.pending}
            onChange={(e) => {
              setFiles(Array.from(e.target.files ?? []));
              action.setError(null);
            }}
            className="text-[15px] text-text file:mr-4 file:rounded-md file:border file:border-border file:bg-surface file:px-4 file:py-2 file:text-text"
          />
          <div className="flex flex-wrap items-center gap-3">
            <PrimaryButton type="button" busy={action.pending} onClick={upload}>
              {progress ? copy.uploading(progress.done, progress.total) : copy.upload}
            </PrimaryButton>
            <SecondaryButton
              type="button"
              busy={action.pending}
              onClick={() => {
                setOpen(false);
                setFiles([]);
                action.setError(null);
              }}
            >
              {copy.cancel}
            </SecondaryButton>
            <FormMessage error={action.error} />
          </div>
        </div>
      ) : (
        <FormMessage error={action.error} done={action.done} />
      )}
    </li>
  );
}

/** Whether every page shown has its link; a link the server couldn't make is said, not hidden. */
function allLinked(classes: GuideClass[]): boolean {
  return classes.every((c) => [c.current, ...c.earlier].every((l) => !l || l.pages.every((p) => p.url)));
}
