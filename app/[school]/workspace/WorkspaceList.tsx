"use client";

/**
 * The Workspace's list (the owner's answer 1a, 2 November 2026): the three
 * tabs with their counts, the search by name, New document, and one row per
 * document with when it last changed, who is editing it, and who it is
 * shared with or whose it is. What each row says is worked out on the server
 * (lib/documents/workspace-view.ts); this part only finds, deletes and puts
 * back, through app/actions/documents.ts, whose answers refresh the page.
 * Upload files, or files dropped on the list, go into My documents
 * (useUploads.ts, pull request 6). When the person has templates (their own
 * or shared with them), New document asks first: a blank page or one of
 * them (the owner's answer 3a, 2 November 2026; pull request 7). It offers
 * the school's documents in use too, to everyone on staff (the owner's
 * answer 2a, 3 November 2026): one naming no child is made at once; one
 * about a child asks which child first (FormatStart.tsx). New sheet makes
 * an empty Rahat sheet at once and opens it (the sheet plan, pull request 2),
 * and New presentation a presentation with its title slide; when the school
 * has a slide template, New presentation asks first: a blank presentation
 * or a copy of the school's (the slides plan, pull request 7).
 */

import Link from "next/link";
import { useRef, useState, type DragEvent } from "react";
import { File, FileImage, FileSpreadsheet, FileText, Pencil, Plus, Presentation, Search, Upload } from "lucide-react";
import {
  createWorkspaceDocument,
  createWorkspaceDocumentFromFormat,
  createWorkspaceDocumentFromTemplate,
  createWorkspaceDeck,
  createWorkspaceDeckFromSchoolTemplate,
  createWorkspaceSheet,
  deleteWorkspaceDocument,
  restoreWorkspaceDocument,
} from "@/app/actions/documents";
import { ConfirmDelete } from "@/components/app/ConfirmDelete";
import { NO_ANSWER } from "@/app/[school]/admin/ui/useSetupAction";
import Button from "@/components/ui/Button";
import type { CardTermChoice } from "@/lib/documents/card-records";
import type { SchoolFormat } from "@/lib/documents/layouts";
import { SCHOOL_DOCUMENT_KIND_NAMES } from "@/lib/documents/school-documents";
import { UPLOAD_ACCEPT } from "@/lib/documents/rules";
import { FILE_WORDS, WORKSPACE_WORDS as w } from "@/lib/documents/words";
import { findRows, tabHref, WORKSPACE_TABS, type WorkspaceRow, type WorkspaceTab } from "@/lib/documents/workspace-view";
import FormatStart from "./FormatStart";
import { useUploads } from "./useUploads";

const CHOICE =
  "flex h-full w-full min-h-[56px] items-center gap-3 rounded-md border border-edge bg-bg px-4 py-3 text-left text-[15px] text-text hover:border-muted cursor-pointer aria-busy:opacity-70 disabled:cursor-not-allowed focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2";

const SMALL_BUTTON =
  "inline-flex items-center justify-center min-h-[44px] px-3 rounded-md text-[15px] font-medium text-text transition-colors duration-150 hover:bg-text/[0.06] focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2 cursor-pointer";

/** A template New document can start from: its owner's name, or null for the person's own. */
export type TemplateChoice = { id: string; title: string; owner: string | null };

export default function WorkspaceList({
  school,
  tab,
  counts,
  rows,
  templates = [],
  formats = [],
  terms = { terms: [], first: null },
  slidesTemplate = false,
}: {
  school: string;
  tab: WorkspaceTab;
  counts: Record<WorkspaceTab, number>;
  rows: WorkspaceRow[];
  templates?: TemplateChoice[];
  /** The school's documents in use, for New document (the owner's answer 2a). */
  formats?: SchoolFormat[];
  /** The current session's terms, for a school document that names a term's records. */
  terms?: { terms: CardTermChoice[]; first: string | null };
  /** Whether the school has a slide template, which New presentation then offers. */
  slidesTemplate?: boolean;
}) {
  const [typed, setTyped] = useState("");
  const [making, setMaking] = useState<string | false>(false);
  const [choosing, setChoosing] = useState(false);
  const [choosingDeck, setChoosingDeck] = useState(false);
  const [format, setFormat] = useState<SchoolFormat | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Why a delete was refused, shown in its own box: never the list's message about an upload or a new document.
  const [refused, setRefused] = useState<{ id: string; why: string } | null>(null);
  const [dropping, setDropping] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const uploads = useUploads(school);
  const shown = findRows(rows, typed);

  // Files dragged from the computer onto the list are uploaded as if chosen.
  const carriesFiles = (e: DragEvent) => Array.from(e.dataTransfer.types).includes("Files");
  function onDragOver(e: DragEvent<HTMLDivElement>) {
    if (!carriesFiles(e)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
    setDropping(true);
  }
  function onDragLeave(e: DragEvent<HTMLDivElement>) {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropping(false);
  }
  function onDrop(e: DragEvent<HTMLDivElement>) {
    if (!carriesFiles(e)) return;
    e.preventDefault();
    setDropping(false);
    void uploads.upload(Array.from(e.dataTransfer.files));
  }

  /** A blank page, a new document from one of the person's templates, or one from a school document that names no child. */
  async function makeDocument(templateId: string | null = null, fromFormat = false) {
    setMaking(templateId ?? "blank");
    setError(null);
    const made = fromFormat
      ? await createWorkspaceDocumentFromFormat(school, { layoutId: templateId! })
      : templateId
        ? await createWorkspaceDocumentFromTemplate(school, { templateId })
        : await createWorkspaceDocument(school, { title: w.untitled });
    if (made.ok) {
      // A full load, not router.push: after a server action Next.js 15.5 can leave the list on screen (#252).
      window.location.assign(`/${school}/workspace/${made.value}`);
      return;
    }
    setMaking(false);
    setError(made.error);
  }

  /** A new, empty sheet, a presentation with its title slide, or a copy of the school's slide template, opened at once. */
  async function makeSheet(kind: "sheet" | "slides" | "slides-template" = "sheet") {
    setMaking(kind);
    setError(null);
    const made =
      kind === "slides-template"
        ? await createWorkspaceDeckFromSchoolTemplate(school)
        : kind === "slides"
          ? await createWorkspaceDeck(school, { title: w.untitledPresentation })
          : await createWorkspaceSheet(school, { title: w.untitledSheet });
    if (made.ok) {
      // A full load, not router.push: after a server action Next.js 15.5 can leave the list on screen (#252).
      window.location.assign(`/${school}/workspace/${made.value}`);
      return;
    }
    setMaking(false);
    setError(made.error);
  }

  async function act(id: string, action: typeof deleteWorkspaceDocument) {
    setBusy(id);
    setError(null);
    const done = await action(school, { documentId: id });
    setBusy(null);
    if (!done.ok) setError(done.error);
  }

  async function remove(id: string) {
    setBusy(id);
    setRefused(null);
    try {
      const done = await deleteWorkspaceDocument(school, { documentId: id });
      if (!done.ok) setRefused({ id, why: done.error });
    } catch {
      // The request itself never came back: said in the box, which stays usable.
      setRefused({ id, why: NO_ANSWER });
    } finally {
      setBusy(null);
    }
  }

  const peopleColumn = tab === "mine" ? w.columns.sharedWith : w.columns.owner;
  // New document asks where to start when there is more than a blank page to offer.
  const offers = templates.length > 0 || formats.length > 0;

  return (
    <div
      className={`relative mt-8 rounded-md ${dropping ? "outline-2 outline-dashed outline-primary outline-offset-8" : ""}`}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
    >
      {dropping ? (
        <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center rounded-md bg-bg/90">
          <p className="flex items-center gap-3 text-[18px] font-medium text-text">
            <Upload aria-hidden="true" className="size-6 text-primary" />
            {FILE_WORDS.dropHere}
          </p>
        </div>
      ) : null}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <nav aria-label={w.tabsLabel} className="flex flex-wrap gap-2">
          {WORKSPACE_TABS.map((t) => (
            <Link
              key={t}
              href={tabHref(school, t)}
              aria-current={t === tab ? "page" : undefined}
              className={`inline-flex min-h-[44px] items-center gap-2 rounded-md px-4 text-[15px] font-medium transition-colors duration-150 focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2 ${
                t === tab ? "bg-text text-bg" : "border border-edge text-text hover:border-muted"
              }`}
            >
              {w.tabs[t]}
              <span className={t === tab ? "text-bg/80" : "text-muted"}>{counts[t]}</span>
            </Link>
          ))}
        </nav>
        <div className="flex flex-wrap items-center gap-3">
          <label className="relative flex min-w-[22rem] items-center">
            <Search aria-hidden="true" className="pointer-events-none absolute left-3 size-5 text-muted" />
            <input
              type="search"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              placeholder={w.find}
              aria-label={w.find}
              className="w-full min-h-[44px] rounded-md border border-edge bg-bg py-2 pl-10 pr-3 text-[18px] text-text placeholder:text-muted focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2"
            />
          </label>
          <input
            ref={picker}
            type="file"
            multiple
            accept={UPLOAD_ACCEPT}
            className="sr-only"
            tabIndex={-1}
            aria-hidden="true"
            onChange={(e) => {
              const files = Array.from(e.target.files ?? []);
              e.target.value = "";
              if (files.length > 0) void uploads.upload(files);
            }}
          />
          <Button type="button" variant="secondary" busy={uploads.state.busy} className="gap-2" title={FILE_WORDS.uploadHint} onClick={() => picker.current?.click()}>
            <Upload aria-hidden="true" className="size-5" />
            {FILE_WORDS.upload}
          </Button>
          <Button
            type="button"
            variant="secondary"
            busy={making === "slides" && !choosingDeck}
            aria-expanded={slidesTemplate ? choosingDeck : undefined}
            aria-controls={slidesTemplate ? "new-presentation-from" : undefined}
            className="gap-2"
            onClick={() => {
              setChoosing(false);
              if (slidesTemplate) setChoosingDeck((c) => !c);
              else void makeSheet("slides");
            }}
          >
            <Presentation aria-hidden="true" className="size-5" />
            {w.newPresentation}
          </Button>
          <Button type="button" variant="secondary" busy={making === "sheet"} className="gap-2" onClick={() => void makeSheet()}>
            <FileSpreadsheet aria-hidden="true" className="size-5" />
            {w.newSheet}
          </Button>
          <Button
            type="button"
            onClick={() => {
              setChoosingDeck(false);
              if (offers) setChoosing((c) => !c);
              else void makeDocument();
            }}
            busy={making === "blank" && !choosing}
            aria-expanded={offers ? choosing : undefined}
            aria-controls={offers ? "new-document-from" : undefined}
            className="gap-2"
          >
            <Plus aria-hidden="true" className="size-5" />
            {w.newDocument}
          </Button>
        </div>
      </div>

      {choosingDeck && slidesTemplate ? (
        <section id="new-presentation-from" aria-labelledby="new-presentation-from-title" className="mt-4 rounded-md border border-edge bg-bg p-5">
          <h2 id="new-presentation-from-title" className="text-[17px] font-semibold text-text">
            {w.presentationFrom}
          </h2>
          <p className="mt-1 text-[15px] text-muted">{w.presentationFromHint}</p>
          <ul className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
            <li>
              <button type="button" onClick={() => void makeSheet("slides")} disabled={making !== false} aria-busy={making === "slides"} className={CHOICE}>
                <Presentation aria-hidden="true" className="size-5 shrink-0 text-muted" />
                <span className="font-medium">{w.blankPresentation}</span>
              </button>
            </li>
            <li>
              <button type="button" onClick={() => void makeSheet("slides-template")} disabled={making !== false} aria-busy={making === "slides-template"} className={CHOICE}>
                <Presentation aria-hidden="true" className="size-5 shrink-0 text-primary" />
                <span className="min-w-0">
                  <span className="block font-medium">{w.schoolSlidesTemplate}</span>
                  <span className="block text-[14px] text-muted">{w.schoolSlidesTemplateHint}</span>
                </span>
              </button>
            </li>
          </ul>
        </section>
      ) : null}

      {choosing && offers ? (
        <section id="new-document-from" aria-labelledby="new-document-from-title" className="mt-4 rounded-md border border-edge bg-bg p-5">
          <h2 id="new-document-from-title" className="text-[17px] font-semibold text-text">
            {w.startFrom}
          </h2>
          <p className="mt-1 text-[15px] text-muted">{w.startFromHint}</p>
          <ul className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
            <li>
              <button type="button" onClick={() => void makeDocument()} aria-busy={making === "blank"} className={CHOICE}>
                <FileText aria-hidden="true" className="size-5 shrink-0 text-muted" />
                <span className="font-medium">{w.blankPage}</span>
              </button>
            </li>
          </ul>
          {templates.length > 0 ? (
            <>
              <h3 className="mt-5 text-[15px] font-medium text-muted">{w.templates}</h3>
              <ul className="mt-2 grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
                {templates.map((t) => (
                  <li key={t.id}>
                    <button type="button" onClick={() => void makeDocument(t.id)} aria-busy={making === t.id} className={CHOICE}>
                      <FileText aria-hidden="true" className="size-5 shrink-0 text-primary" />
                      <span className="min-w-0">
                        <span className="block truncate font-medium">{t.title}</span>
                        <span className="block text-[14px] text-muted">{t.owner ? w.theirTemplate(t.owner) : w.yourTemplate}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          ) : null}
          {formats.length > 0 ? (
            <>
              <h3 className="mt-5 text-[15px] font-medium text-muted">{w.schoolDocuments}</h3>
              <ul className="mt-2 grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
                {formats.map((f) => (
                  <li key={f.id}>
                    <button
                      type="button"
                      onClick={() => (f.needs.child ? setFormat(f) : void makeDocument(f.id, true))}
                      aria-busy={making === f.id}
                      aria-pressed={f.needs.child ? format?.id === f.id : undefined}
                      className={`${CHOICE} aria-pressed:border-text`}
                    >
                      <FileText aria-hidden="true" className="size-5 shrink-0 text-primary" />
                      <span className="min-w-0">
                        <span className="block truncate font-medium">{f.name}</span>
                        <span className="block text-[14px] text-muted">{SCHOOL_DOCUMENT_KIND_NAMES[f.kind]}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
              {format ? (
                <FormatStart
                  // A new choice starts with no child chosen.
                  key={format.id}
                  school={school}
                  format={format}
                  terms={terms.terms}
                  firstTerm={terms.first}
                  onCancel={() => setFormat(null)}
                />
              ) : null}
            </>
          ) : null}
        </section>
      ) : null}

      {uploads.state.progress || uploads.state.done ? (
        <p role="status" className="mt-4 rounded-md bg-surface px-4 py-3 text-[15px] text-text">
          {uploads.state.progress ?? uploads.state.done}
        </p>
      ) : null}
      {uploads.state.problems.length > 0 ? (
        <div role="alert" className="mt-4 rounded-md bg-error px-4 py-3 text-[15px] text-on-error">
          <ul className="flex flex-col gap-1">
            {uploads.state.problems.map((p, i) => (
              <li key={i}>{p}</li>
            ))}
          </ul>
        </div>
      ) : null}

      {error ? (
        <p role="alert" className="mt-4 rounded-md bg-error px-4 py-3 text-[15px] text-on-error">
          {error}
        </p>
      ) : null}

      {rows.length === 0 ? (
        <p className="mt-6 text-[18px] leading-[1.55] text-text">{w.none[tab]}</p>
      ) : shown.length === 0 ? (
        <p className="mt-6 text-[18px] leading-[1.55] text-text">{w.none.found}</p>
      ) : (
        <div className="mt-6 overflow-x-auto rounded-md border border-border bg-surface">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-border text-[15px] text-muted">
                <th scope="col" className="px-5 py-3 font-medium">
                  {w.columns.name}
                </th>
                <th scope="col" className="px-5 py-3 font-medium">
                  {tab === "deleted" ? w.columns.deleted : w.columns.changed}
                </th>
                <th scope="col" className="px-5 py-3 font-medium">
                  {peopleColumn}
                </th>
                <th scope="col" className="px-5 py-3">
                  <span className="sr-only">{w.columns.actions}</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {shown.map((r) => (
                <tr key={r.id} className="align-middle">
                  <td className="px-5 py-3">
                    <div className="flex items-start gap-3">
                      {r.isUpload ? (
                        <UploadIcon kind={r.fileKind} />
                      ) : r.isSheet ? (
                        <FileSpreadsheet aria-hidden="true" className="mt-0.5 size-6 shrink-0 text-primary" />
                      ) : r.isSlides ? (
                        <Presentation aria-hidden="true" className="mt-0.5 size-6 shrink-0 text-primary" />
                      ) : (
                        <FileText aria-hidden="true" className="mt-0.5 size-6 shrink-0 text-primary" />
                      )}
                      <div className="min-w-0">
                        {tab === "deleted" ? (
                          <span className="text-[18px] font-medium leading-[1.4] text-text [overflow-wrap:anywhere]">{r.title}</span>
                        ) : (
                          <Link
                            href={`/${school}/workspace/${r.id}`}
                            className="text-[18px] font-medium leading-[1.4] text-text underline-offset-4 [overflow-wrap:anywhere] hover:underline focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2"
                          >
                            {r.title}
                          </Link>
                        )}
                        {r.fileKind || r.isTemplate || r.editing ? (
                          <p className="mt-0.5 flex flex-wrap items-center gap-x-3 text-[15px] leading-[1.5] text-muted">
                            {r.fileKind ? <span>{r.fileKind}</span> : null}
                            {r.isTemplate ? <span>{w.template}</span> : null}
                            {r.editing ? (
                              <span className="inline-flex items-center gap-1 font-medium text-primary">
                                <Pencil aria-hidden="true" className="size-4" />
                                {r.editing}
                              </span>
                            ) : null}
                          </p>
                        ) : null}
                      </div>
                    </div>
                  </td>
                  <td className="px-5 py-3 text-[15px] leading-[1.5] text-text">{r.when}</td>
                  <td className={`px-5 py-3 text-[15px] leading-[1.5] ${r.peopleMuted ? "text-muted" : "text-text"}`}>{r.people}</td>
                  <td className="px-5 py-2">
                    <div className="flex flex-wrap items-center justify-end gap-1">
                      {r.canShare ? (
                        <Link href={`/${school}/workspace/${r.id}?share=1`} className={SMALL_BUTTON} aria-label={`${w.share} ${r.title}`}>
                          {w.share}
                        </Link>
                      ) : null}
                      {r.canDelete ? (
                        <ConfirmDelete
                          label={w.delete}
                          ariaLabel={`${w.delete} ${r.title}`}
                          className={SMALL_BUTTON}
                          what={r.title}
                          note={w.deleteNote}
                          pending={busy === r.id}
                          error={refused?.id === r.id ? refused.why : null}
                          onConfirm={() => void remove(r.id)}
                          onCancel={() => setRefused(null)}
                        />
                      ) : null}
                      {r.canRestore ? (
                        <Button
                          type="button"
                          variant="secondary"
                          busy={busy === r.id}
                          aria-label={`${w.restore}: ${r.title}`}
                          onClick={() => act(r.id, restoreWorkspaceDocument)}
                        >
                          {w.restore}
                        </Button>
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/** An upload's icon by its kind, so a spreadsheet and a PDF of the same name look different in the list. */
function UploadIcon({ kind }: { kind: string | null }) {
  const Icon = kind === "Excel file" || kind === "CSV file" ? FileSpreadsheet : kind === "Picture" ? FileImage : kind === "PowerPoint file" ? Presentation : File;
  return <Icon aria-hidden="true" className="mt-0.5 size-6 shrink-0 text-muted" />;
}
