"use client";

/**
 * An uploaded file, open in the Workspace (the documents' core, pull request
 * 6; docs/documents-plan.md, decision 2 and "Reading files"). The file is
 * shown inside Rahat and never edited: a PDF page after page (PdfView.tsx),
 * a picture as it is, a Word file as it reads in Rahat, an Excel or CSV file
 * as a table with its sheets, a PowerPoint file as its slides' words, a text
 * file as its words. The older Word, Excel and PowerPoint formats are opened
 * as they are. Open the file and Save a copy are always there (Open the
 * file shows a PDF, a picture or a text file in a new tab, and saves any
 * other kind under its own name, which a browser cannot show), and the
 * person who uploaded a Word file can make a Rahat document from it, which
 * opens at once with the file kept beside it. An Excel or CSV file becomes
 * a Rahat sheet the same way (the sheet plan, pull request 7), and a
 * PowerPoint file a Rahat presentation (the slides plan, pull request 7);
 * when part of the file did not come across as it was, the page says what
 * before the sheet or the presentation opens.
 *
 * A PDF and a picture come from a ten-minute link the person's own read
 * allows (workspaceFileLink); the rest is read by Rahat's server
 * (app/api/documents/[documentId]/preview). No model is called.
 */

import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { File } from "lucide-react";
import { makeDeckFromUpload, makeDocumentFromUpload, makeSheetFromUpload, workspaceFileLink, type MadeDeck, type MadeSheet } from "@/app/actions/documents";
import RahatEditor from "@/components/documents/editor/RahatEditor";
import Button from "@/components/ui/Button";
import type { DocumentFont } from "@/lib/documents/fonts";
import type { DocumentFile } from "@/lib/documents/reads";
import { COLUMNS_SHOWN, POWERPOINT_UPLOAD_TYPE, ROWS_SHOWN, WORD_TYPE, browserShows, isSheetUpload, viewKindOf, type FilePreview, type SheetView } from "@/lib/documents/reading/kinds";
import { FILE_WORDS as words, WORKSPACE_WORDS as w } from "@/lib/documents/words";
import { fileWords } from "@/lib/documents/workspace-view";

// PDF.js is large; only a PDF's page loads it, and only in the browser.
const PdfView = dynamic(() => import("./PdfView"), { ssr: false, loading: () => <Note>{words.opening}</Note> });

type Body = Parameters<typeof RahatEditor>[0]["body"];

type Shown = { state: "loading" } | { state: "link"; url: string } | { state: "preview"; preview: FilePreview } | { state: "problem"; message: string };

export default function FileView({
  school,
  schoolId,
  documentId,
  file,
  mine,
  deleted,
  font,
  onProblem,
}: {
  school: string;
  schoolId: string;
  documentId: string;
  file: DocumentFile;
  /** The person uploaded it, so may make a Rahat document from it. */
  mine: boolean;
  deleted: boolean;
  font: DocumentFont;
  onProblem: (message: string | null) => void;
}) {
  const router = useRouter();
  const kind = viewKindOf(file.contentType);
  const [shown, setShown] = useState<Shown>({ state: "loading" });
  const [busy, setBusy] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  /** A sheet or presentation made from the file, when part of it did not come across as it was: what, before it opens. */
  const [madeSheet, setMadeSheet] = useState<{ documentId: string; lines: string[]; deck: boolean } | null>(null);

  useEffect(() => {
    if (deleted || kind === "old") return;
    let live = true;
    setShown({ state: "loading" });
    (async () => {
      if (kind === "pdf" || kind === "picture") {
        const link = await workspaceFileLink(school, { fileId: file.id });
        if (live) setShown(link.ok ? { state: "link", url: link.value } : { state: "problem", message: link.error });
        return;
      }
      try {
        const res = await fetch(`/api/documents/${documentId}/preview?school=${schoolId}`, { cache: "no-store" });
        const answer = (await res.json()) as { ok: true; preview: FilePreview } | { ok: false; error: string };
        if (live) setShown(answer.ok ? { state: "preview", preview: answer.preview } : { state: "problem", message: answer.error });
      } catch {
        if (live) setShown({ state: "problem", message: words.failed });
      }
    })();
    return () => {
      live = false;
    };
  }, [school, schoolId, documentId, file.id, kind, deleted, attempt]);

  /**
   * The file itself, in a new tab or saved under its name. Open the file saves it too when the
   * browser cannot show its kind (a Word, Excel or PowerPoint file), rather than leave an empty tab
   * and a download named by its storage id (#813).
   */
  const openFile = (download: boolean) => async () => {
    const saving = download || !browserShows(kind);
    setBusy(download ? "save" : "open");
    onProblem(null);
    // Opened before the link arrives, so the browser does not take it for a pop-up.
    const tab = saving ? null : window.open("", "_blank");
    const link = await workspaceFileLink(school, { fileId: file.id, download: saving });
    setBusy(null);
    if (!link.ok) {
      tab?.close();
      onProblem(link.error);
      return;
    }
    if (tab) {
      tab.opener = null;
      tab.location.href = link.value;
      return;
    }
    // The link saves the file under its own name (Content-Disposition), so the page stays where it is.
    const save = document.createElement("a");
    save.href = link.value;
    save.rel = "noopener";
    save.click();
  };

  const make = useCallback(async () => {
    setBusy("make");
    onProblem(null);
    const made = await makeDocumentFromUpload(school, { documentId });
    if (made.ok) {
      router.push(`/${school}/workspace/${made.value.documentId}`);
      return;
    }
    setBusy(null);
    onProblem(made.error);
  }, [school, documentId, router, onProblem]);

  const makeSheet = useCallback(async () => {
    setBusy("make");
    onProblem(null);
    const made = await makeSheetFromUpload(school, { documentId });
    if (!made.ok) {
      setBusy(null);
      onProblem(made.error);
      return;
    }
    const lines = leftOutLines(made.value.report);
    if (lines.length === 0) {
      router.push(`/${school}/workspace/${made.value.documentId}`);
      return;
    }
    setBusy(null);
    setMadeSheet({ documentId: made.value.documentId, lines, deck: false });
  }, [school, documentId, router, onProblem]);

  const makeDeck = useCallback(async () => {
    setBusy("make");
    onProblem(null);
    const made = await makeDeckFromUpload(school, { documentId });
    if (!made.ok) {
      setBusy(null);
      onProblem(made.error);
      return;
    }
    const lines = deckLeftOutLines(made.value.report);
    if (lines.length === 0) {
      router.push(`/${school}/workspace/${made.value.documentId}`);
      return;
    }
    setBusy(null);
    setMadeSheet({ documentId: made.value.documentId, lines, deck: true });
  }, [school, documentId, router, onProblem]);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center gap-4 rounded-md border border-border bg-surface p-5">
        <File aria-hidden="true" className="size-9 shrink-0 text-muted" />
        {/* At least 20rem for the name, so the buttons move under it rather than squeeze it onto three lines. */}
        <div className="min-w-0 flex-1 basis-80">
          <p className="text-[18px] font-medium text-text break-words">{file.name}</p>
          <p className="text-[15px] text-muted">{fileWords(file.contentType, file.sizeBytes)}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {mine && !deleted && file.contentType === WORD_TYPE ? (
            <Button type="button" busy={busy === "make"} onClick={make} title={words.makeNote}>
              {words.makeDocument}
            </Button>
          ) : null}
          {mine && !deleted && !madeSheet && isSheetUpload(file.contentType) ? (
            <Button type="button" busy={busy === "make"} onClick={makeSheet} title={words.makeSheetNote}>
              {words.makeSheet}
            </Button>
          ) : null}
          {mine && !deleted && !madeSheet && file.contentType === POWERPOINT_UPLOAD_TYPE ? (
            <Button type="button" busy={busy === "make"} onClick={makeDeck} title={words.makeDeckNote}>
              {words.makeDeck}
            </Button>
          ) : null}
          <Button type="button" variant="secondary" busy={busy === "open"} onClick={openFile(false)}>
            {words.openFile}
          </Button>
          <Button type="button" variant="secondary" busy={busy === "save"} onClick={openFile(true)}>
            {words.saveCopy}
          </Button>
        </div>
      </div>

      {madeSheet ? (
        <div role="status" className="flex flex-wrap items-center justify-between gap-4 rounded-md bg-surface px-4 py-3 text-[15px] leading-[1.5] text-text">
          <div className="flex min-w-0 flex-1 basis-96 flex-col gap-1">
            <p className="font-medium">{madeSheet.deck ? words.deckMade : words.sheetMade}</p>
            {madeSheet.lines.map((line) => (
              <p key={line}>{line}</p>
            ))}
          </div>
          <a href={`/${school}/workspace/${madeSheet.documentId}`} className="font-medium text-primary underline-offset-4 hover:underline">
            {madeSheet.deck ? words.openDeck : words.openSheet}
          </a>
        </div>
      ) : null}

      {/* A deleted file's page says so above, with Put it back. */}
      {deleted ? null : kind === "old" ? (
        <Note>{words.old}</Note>
      ) : shown.state === "loading" ? (
        <Note>{words.opening}</Note>
      ) : shown.state === "problem" ? (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-md bg-error px-4 py-3 text-[15px] text-on-error">
          <p>{shown.message}</p>
          <button type="button" className="font-medium underline underline-offset-4" onClick={() => setAttempt((n) => n + 1)}>
            {words.tryAgain}
          </button>
        </div>
      ) : shown.state === "link" ? (
        kind === "pdf" ? (
          <PdfView url={shown.url} name={file.name} />
        ) : (
          // A picture from the school's own private file store, through a ten-minute link.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={shown.url} alt={file.name} className="mx-auto h-auto max-w-full rounded-md border border-border" />
        )
      ) : (
        <Preview preview={shown.preview} name={file.name} font={font} mine={mine && !madeSheet} />
      )}
    </div>
  );
}

function Note({ children }: { children: ReactNode }) {
  return <p className="rounded-md bg-surface px-4 py-3 text-[15px] leading-[1.5] text-text">{children}</p>;
}

// `mine` is false once the sheet or presentation is made from the file, so its note goes with its button.
function Preview({ preview, name, font, mine }: { preview: FilePreview; name: string; font: DocumentFont; mine: boolean }) {
  if (preview.kind === "word") {
    return (
      <div className="flex flex-col gap-4">
        <Note>
          {words.wordNote}
          {mine ? ` ${words.makeNote}` : ""}
          {preview.picturesLeftOut > 0 ? ` ${words.picturesLeftOut(preview.picturesLeftOut)}` : ""}
        </Note>
        <RahatEditor body={preview.body as Body} editable={false} font={font} label={name} />
      </div>
    );
  }
  if (preview.kind === "sheet") {
    if (!mine) return <Sheets sheets={preview.sheets} more={preview.moreSheets} />;
    return (
      <div className="flex flex-col gap-4">
        <Note>{words.makeSheetNote}</Note>
        <Sheets sheets={preview.sheets} more={preview.moreSheets} />
      </div>
    );
  }
  if (preview.kind === "slides") {
    return (
      <div className="flex flex-col gap-4">
        <Note>
          {words.slidesNote}
          {mine ? ` ${words.makeDeckNote}` : ""}
        </Note>
        <ol className="flex flex-col gap-4">
          {preview.slides.map((s) => (
            <li key={s.number} className="rounded-md border border-border bg-bg p-5">
              <p className="text-[15px] font-medium text-muted">{words.slide(s.number)}</p>
              {s.title ? <h2 className="mt-1 font-heading text-[22px] font-semibold leading-[1.3] text-text">{s.title}</h2> : null}
              {s.lines.length > 0 ? (
                <ul className="mt-2 flex flex-col gap-1 text-[18px] leading-[1.5] text-text">
                  {s.lines.map((line, i) => (
                    <li key={i}>{line}</li>
                  ))}
                </ul>
              ) : s.title ? null : (
                <p className="mt-1 text-[15px] text-muted">{words.emptySlide}</p>
              )}
            </li>
          ))}
        </ol>
        {preview.moreSlides > 0 ? <p className="text-[15px] text-muted">{words.moreSlides(preview.moreSlides)}</p> : null}
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-3">
      <pre className="whitespace-pre-wrap break-words rounded-md border border-border bg-bg p-6 font-body text-[18px] leading-[1.55] text-text">{preview.text}</pre>
      {preview.cut ? <p className="text-[15px] text-muted">{words.textCut}</p> : null}
    </div>
  );
}

/** Spreadsheet column names: A to Z, then AA, AB… */
function columnName(i: number): string {
  let n = i + 1;
  let name = "";
  while (n > 0) {
    const r = (n - 1) % 26;
    name = String.fromCharCode(65 + r) + name;
    n = Math.floor((n - 1) / 26);
  }
  return name;
}

function Sheets({ sheets, more }: { sheets: SheetView[]; more: number }) {
  const [at, setAt] = useState(0);
  const sheet = sheets[at];
  return (
    <div className="flex flex-col gap-3">
      {sheets.length > 1 ? (
        <div role="tablist" aria-label={words.sheetsLabel} className="flex flex-wrap gap-2">
          {sheets.map((s, i) => (
            <button
              key={i}
              type="button"
              role="tab"
              aria-selected={i === at}
              onClick={() => setAt(i)}
              className={`min-h-[44px] rounded-md px-4 text-[15px] font-medium transition-colors duration-150 focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2 ${
                i === at ? "bg-text text-bg" : "border border-edge text-text hover:border-muted"
              }`}
            >
              {s.name}
            </button>
          ))}
        </div>
      ) : null}
      {!sheet || sheet.rows.length === 0 ? (
        <Note>{words.emptySheet}</Note>
      ) : (
        <div className="max-h-[75vh] overflow-auto rounded-md border border-border bg-bg">
          <table className="border-collapse text-left text-[15px] leading-[1.4] text-text">
            <thead className="sticky top-0 bg-surface">
              <tr>
                <th scope="col" className="sticky left-0 border-b border-r border-border bg-surface px-2 py-1">
                  <span className="sr-only">{w.columns.name}</span>
                </th>
                {sheet.rows[0]!.map((_, c) => (
                  <th key={c} scope="col" className="border-b border-r border-border px-3 py-1 text-center font-medium text-muted">
                    {columnName(c)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sheet.rows.map((row, r) => (
                <tr key={r}>
                  <th scope="row" className="sticky left-0 border-b border-r border-border bg-surface px-2 py-1 text-right font-medium text-muted">
                    {r + 1}
                  </th>
                  {row.map((cell, c) => (
                    <td key={c} className="max-w-[24rem] whitespace-pre-wrap border-b border-r border-border px-3 py-1 align-top">
                      {cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {sheet && sheet.totalRows > ROWS_SHOWN ? (
        <p className="text-[15px] text-muted">{words.rowsShown(ROWS_SHOWN, sheet.totalRows)}</p>
      ) : null}
      {sheet && sheet.totalColumns > COLUMNS_SHOWN ? <p className="text-[15px] text-muted">{words.columnsShown(COLUMNS_SHOWN, sheet.totalColumns)}</p> : null}
      {more > 0 ? <p className="text-[15px] text-muted">{words.moreSheets(more)}</p> : null}
    </div>
  );
}

/** What did not come across from the file as it was, one line each. */
function leftOutLines(report: MadeSheet["report"]): string[] {
  return [
    report.tabsLeftOut > 0 ? words.tabsLeftOut(report.tabsLeftOut) : null,
    report.linesLeftOut ? words.linesLeftOut : null,
    report.formulasAsValues > 0 ? words.formulasAsValues(report.formulasAsValues) : null,
    report.cellsCut > 0 ? words.cellsCut(report.cellsCut) : null,
  ].filter((line): line is string => line !== null);
}

/** What did not come across from a PowerPoint file as it was, one line each. */
function deckLeftOutLines(report: MadeDeck["report"]): string[] {
  return [
    report.slidesLeftOut > 0 ? words.slidesLeftOut(report.slidesLeftOut) : null,
    report.picturesLeftOut > 0 ? words.deckPicturesLeftOut(report.picturesLeftOut) : null,
    report.chartsLeftOut > 0 ? words.chartsLeftOut(report.chartsLeftOut) : null,
    report.wordsCut > 0 ? words.deckWordsCut(report.wordsCut) : null,
    report.tablesCut > 0 ? words.deckTablesCut(report.tablesCut) : null,
    report.boxesLeftOut > 0 ? words.boxesLeftOut(report.boxesLeftOut) : null,
    report.notesCut > 0 ? words.notesCut(report.notesCut) : null,
  ].filter((line): line is string => line !== null);
}
