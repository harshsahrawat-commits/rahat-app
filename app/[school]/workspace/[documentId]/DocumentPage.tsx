"use client";

/**
 * A document of the Workspace, open (the documents' core brief, pull request
 * 4; the owner's answers of 2 November 2026).
 *
 * 4a: opening a document the person may edit starts editing at once: the
 * page takes the two-minute lock, shows the newest version, and saves as
 * they type (useDocumentSaving.ts). Ten minutes without typing lets go of
 * the lock and offers Edit again; Done editing lets go at once. Leaving the
 * page saves what is left and lets go too.
 *
 * 3a: while a colleague is editing, the page says who, follows their saves
 * every 20 seconds, and offers Take over after one question. The colleague
 * keeps everything they saved; their last unsaved seconds stay on their
 * screen with Save as a copy.
 *
 * 2a: one panel beside the page switches between Comments and Versions
 * (SidePanel.tsx); the words a comment is about are tinted on the page. An
 * older version is looked at in place of the page, and brought back by
 * whoever is editing; the version it replaces stays in Versions.
 *
 * Download (DownloadMenu.tsx, pull request 5) gives the newest saved
 * version as a PDF or a Word file, saving the editor's last
 * words first.
 *
 * When the person asks the Rahat bar on this page while editing, the page
 * saves first and holds its words still until the answer ends; a change
 * Rahat made (edit_text, saved as the next version under the person's lock)
 * then comes in as one step Ctrl+Z takes back, and saving carries on from
 * Rahat's version (lib/documents/rahat-writes.ts).
 *
 * A Rahat sheet (the sheet plan, pull request 2) opens the same way: the
 * grid (components/documents/sheet/SheetGrid.tsx) in place of the page,
 * with the same lock, saving as they type, Versions, comments on the cells
 * selected, sharing and Save as a copy. A sheet is never issued, sent to be
 * issued or kept as a template, and downloads as an Excel file or a CSV
 * file of the tab in view rather than a PDF or Word file.
 *
 * A Rahat presentation (the slides plan, pull request 2) opens the same way
 * too: the slide editor (components/documents/slides/SlidesEditor.tsx) in
 * place of the page, with the lock, saving as they type, Versions, comments
 * on the slide in view, sharing and Save as a copy. Like a sheet it is never
 * issued or kept as a template; its PowerPoint and PDF downloads come with
 * the slides plan's pull request 5.
 *
 * Every rule (who may edit, the lock, the version check) is the database's;
 * the page only asks and says what came back, through
 * app/actions/documents.ts. An uploaded file is not edited: its page shows
 * the file inside Rahat and its comments (FileView.tsx, pull request 6). A
 * document made from an uploaded Word file names it, with Open the original,
 * which goes to the upload's own page; a colleague who may open only the
 * document is given Save the original, which saves the file under its name.
 *
 * Issue (IssuePanel.tsx, pull request 10) is the principal's and the admin's:
 * it takes the panel's place beside the page, and what has been issued from
 * the document is listed above the page, each with Download the issued PDF
 * and, for a child's document not shown yet, Show family.
 *
 * Everyone else who may edit it has Send to be issued instead (part b): the
 * same panel, with a note, sends it to the principal and the admin. While it
 * waits it stays exactly as sent (the owner's answer of 3 November 2026):
 * nobody edits it, and the page says who sent it and when, with Take back
 * for the sender and the owner, after which editing starts again. Whoever
 * may issue it sees the sender's note, Issue, and Send back with a note of
 * their own, which the page then shows until the document is sent again.
 *
 * Whoever may issue can tick "It needs signatures" in the same panel and send
 * it for signing (the signing tail's S2): it is numbered and printed at once,
 * and the signing page opens. While its issue collects signatures nobody edits
 * the document, Issue is not offered again, and the page says how many have
 * signed, with Open the signing.
 *
 * Typing "@" in a document while editing picks a colleague from the school's
 * current staff (audit F-272, decided by Harsh on 5 December 2026): the name
 * goes on the page, and the owner is asked "Share with Ritu Sharma?" before
 * the colleague can open it (MentionShareAsk.tsx); a colleague who may edit
 * it is told only the owner can share it.
 */

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft } from "lucide-react";
import {
  lockWorkspaceDocument,
  renameWorkspaceDocument,
  restoreWorkspaceDocument,
  saveWorkspaceDocumentAsCopy,
  saveWorkspaceDocumentAsTemplate,
  setSchoolSlidesTemplateTo,
  unlockWorkspaceDocument,
  workspaceFileLink,
  sheetChartsForSlides,
  sheetsForSlides,
  workspaceNewest,
  workspaceVersion,
} from "@/app/actions/documents";
import { showIssuedDocumentToFamily } from "@/app/actions/issue";
import { sendBackIssueRequest, takeBackIssueRequest } from "@/app/actions/issue-requests";
import RahatEditor, { type EditorHandle } from "@/components/documents/editor/RahatEditor";
import { afterMention } from "@/lib/documents/mention-share";
import MentionShareAsk, { type MentionAsk } from "./MentionShareAsk";
import SheetGrid, { type SheetHandle } from "@/components/documents/sheet/SheetGrid";
import SlidesEditor, { type SlidesHandle } from "@/components/documents/slides/SlidesEditor";
import SavingStatus, { savingNeedsYou } from "@/components/documents/editor/SavingStatus";
import { useDocumentSaving } from "@/components/documents/editor/useDocumentSaving";
import Button from "@/components/ui/Button";
import { fontStack, type DocumentFont } from "@/lib/documents/fonts";
import type { LetterheadView } from "@/lib/documents/look";
import type { Highlight } from "@/lib/documents/editor/highlights";
import { RAHAT_WRITING, RAHAT_WROTE, type WritingDetail, type WroteDetail } from "@/lib/documents/rahat-writes";
import { namesCorrecting, replaceableOf, type Replaceable } from "@/lib/documents/corrections";
import { ISSUE_KINDS } from "@/lib/documents/issue";
import type { IssueEntry, IssueStart } from "@/lib/documents/issued";
import type { Colleague, DocumentView, VersionEntry } from "@/lib/documents/reads";
import type { SigningSuggestion } from "@/lib/admissions/leaving";
import type { RequestState } from "@/lib/documents/requests";
import { EMPTY_BODY, TITLE_MAX } from "@/lib/documents/rules";
import { downloadsFor } from "@/lib/documents/print/downloads";
import {
  FILE_WORDS,
  inSentence,
  ISSUE_WORDS,
  REQUEST_NOTE_MAX,
  REQUEST_WORDS,
  SIGNING_SCREEN_WORDS,
  WORKSPACE_WORDS as w,
  whenInWords,
} from "@/lib/documents/words";
import { dayInWords } from "@/lib/school/dates";
import { TextAreaField } from "../../admin/ui/fields";
import DownloadMenu from "./DownloadMenu";
import FileView from "./FileView";
import IssuePanel from "./IssuePanel";
import ShareDialog from "./ShareDialog";
import SidePanel from "./SidePanel";
import { slidePicturesFor } from "./slide-pictures";
import { WORKING_FILES_WORDS } from "@/lib/leaving/working-files";

type Body = Parameters<EditorHandle["setBody"]>[0];

/** What the page asks of the document's editor or the sheet's grid, alike. */
type PageHandle = Pick<SheetHandle, "setBody" | "takeBody" | "hold" | "selection"> & { getBody: () => unknown; tabInView?: () => string };

/**
 * reading: not editing (may only view, a colleague is editing, deleted, an
 * upload, done editing, or let go after ten minutes); opening: taking the
 * lock; editing: holding it and saving as they type; stopped: saving was
 * refused for good, and the person's words wait on screen for Save as a copy.
 */
type Mode = "reading" | "opening" | "editing" | "stopped";

/** While a colleague edits, the page reads their newest save this often. */
const FOLLOW_EVERY_MS = 20_000;

/** Who holds the lock, when the database does not say. */
const SOMEONE = "A colleague";

const QUIET_BUTTON =
  "inline-flex min-h-[44px] items-center rounded-md px-3 text-[15px] font-medium text-text hover:bg-text/[0.06] focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2 cursor-pointer";
const BANNER = "flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-md px-4 py-3 text-[15px] leading-[1.5]";

export default function DocumentPage({
  school,
  me,
  view,
  versions,
  candidates,
  mentionable = [],
  signers,
  signingSuggestion = null,
  requestNote = "",
  font,
  letterhead,
  headingColour = null,
  issueStart,
  issues,
  request,
  openShare,
  openIssue,
  correcting,
  slidesTemplate = null,
  originalId = null,
  fromLeaver = null,
}: {
  school: string;
  me: string;
  view: DocumentView;
  versions: VersionEntry[];
  candidates: Colleague[];
  /** Whom "@" offers in a document being edited: the school's current staff, the person left out (audit F-272). */
  mentionable?: Colleague[];
  /** Whom the issuer can ask to sign, the issuer included; empty for everyone else. */
  signers: Colleague[];
  /** A leaver's transfer certificate: the signers its Issue panel starts with (S3). */
  signingSuggestion?: SigningSuggestion | null;
  /** What Request issue's note starts with: who asked for this certificate and what for, when a family did (the office plan's A3). */
  requestNote?: string;
  font: DocumentFont;
  /** The school's letterhead (School set-up › Documents), drawn where the document places it. */
  letterhead: LetterheadView;
  /** The heading colour of the school's own slide theme, or null for Rahat's own. */
  headingColour?: string | null;
  /** What Issue starts from; null for an upload or a deleted document. */
  issueStart: IssueStart | null;
  /** What has been issued from this document, newest first. */
  issues: IssueEntry[];
  /** Whether it waits to be issued, or was sent back, and by whom. */
  request: RequestState;
  openShare: boolean;
  /** "Issue" from Waiting for you: Issue opens at once for whoever may issue. */
  openIssue: boolean;
  /** The issued copy "Correct it" named (?correct=), while it can still be replaced. */
  correcting: Replaceable | null;
  /**
   * A presentation and the school's slide template (the slides plan, pull request 7): whether it
   * is the template, and whether its owner, the admin or the principal, may make it so or stop.
   */
  slidesTemplate?: { isThis: boolean; mayChoose: boolean } | null;
  /** The Workspace upload it was made from, when that page is the person's to open; Open the original goes there (#813). */
  originalId?: string | null;
  /** A passage Rahat sent from a leaver's working file (F-068): where it came from, and Rahat's reason. */
  fromLeaver?: { line: string; reason: string | null } | null;
}) {
  const documentId = view.id;
  const isDocument = view.kind === "document";
  const isSheet = view.kind === "sheet";
  const isSlides = view.kind === "slides";
  // A Rahat document, sheet or presentation: edited in Rahat, under the lock, with Versions.
  const isRahatFile = isDocument || isSheet || isSlides;
  // What the page falls back to when the editor or grid has nothing to give.
  const blank = isSheet || isSlides ? view.body : EMPTY_BODY;
  // The school's own slide theme carries the letterhead's name and logo (lib/slides/look.ts, brandPlaces).
  const slidesBrand = useMemo(() => ({ name: letterhead.name, logo: letterhead.logo }), [letterhead.name, letterhead.logo]);
  // A deck's pictures are files in the school's store (./slide-pictures.ts); an older version only shows them.
  const slidePictures = useMemo(() => slidePicturesFor(school), [school]);
  const slidePicturesShown = useMemo(() => ({ links: slidePictures.links }), [slidePictures]);
  // A chart on a slide is copied from one of the person's sheets (lib/slides/chart.ts).
  const slideCharts = useMemo(() => ({ sheets: () => sheetsForSlides(school), charts: (documentId: string) => sheetChartsForSlides(school, { documentId }) }), [school]);
  const deleted = view.deletedAt !== null;
  const mayEdit = view.access === "own" || view.access === "edit";
  // A document waiting to be issued stays exactly as sent until it is taken back.
  const waiting = request.open;
  // An issue made from it collecting signatures: nobody edits it meanwhile, as the database holds too.
  const collecting = issues.find((x) => !x.printed && x.signing?.status === "waiting") ?? null;
  const canEdit = mayEdit && isRahatFile && !deleted && !waiting && !collecting;
  const firstEditor = view.lock && !view.lock.byMe ? view.lock.name : null;

  const handle = useRef<PageHandle | null>(null);
  const [ready, setReady] = useState(false);
  // The version on screen. A ref, because the saving line reads it when a turn starts.
  const screen = useRef({ versionNo: view.versionNo, savedAt: view.savedAt });
  const [onScreen, setOnScreen] = useState(view.versionNo);
  const [mode, setMode] = useState<Mode>(canEdit && !firstEditor ? "opening" : "reading");
  const [edited, setEdited] = useState(false);
  const [otherEditor, setOtherEditor] = useState<string | null>(firstEditor);
  const [askingTakeOver, setAskingTakeOver] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [news, setNews] = useState<string | null>(null);
  const [copyId, setCopyId] = useState<string | null>(null);
  const [templateId, setTemplateId] = useState<string | null>(null);
  const [schoolTemplate, setSchoolTemplate] = useState(slidesTemplate?.isThis === true);
  // The server's answer wins when it changes, after Restore or a colleague's choice.
  const serverSaysTemplate = slidesTemplate?.isThis === true;
  useEffect(() => setSchoolTemplate(serverSaysTemplate), [serverSaysTemplate]);
  const [busy, setBusy] = useState<string | null>(null);
  const [looking, setLooking] = useState<{ entry: VersionEntry; body: unknown } | null>(null);
  const [renaming, setRenaming] = useState(false);
  const [shareOpen, setShareOpen] = useState(openShare);
  const mayIssue = isDocument && !deleted && issueStart?.mayIssue === true;
  const [issuing, setIssuing] = useState(openIssue && !openShare && mayIssue);
  const [sending, setSending] = useState(false);
  const [askingTakeBack, setAskingTakeBack] = useState(false);
  const [sendingBack, setSendingBack] = useState(false);
  const [reply, setReply] = useState("");
  const [askingShow, setAskingShow] = useState<string | null>(null);
  // "@" picked a colleague: the owner's share step, or the note that only the owner shares (audit F-272).
  const [mentionAsk, setMentionAsk] = useState<MentionAsk | null>(null);
  const [mentionShared, setMentionShared] = useState<string | null>(null);
  const editorFocus = useRef<(() => void) | null>(null);
  // Only a printed issue is issued: a number whose printing failed is spent and checks as nothing.
  const issued = issues.filter((x) => x.printed);
  // What a new issue can replace (part c): this document's copies still standing, and the one "Correct it" named.
  const replaceable = useMemo(() => {
    const own = replaceableOf(issues);
    return correcting && !own.some((x) => x.id === correcting.id) ? [correcting, ...own] : own;
  }, [issues, correcting]);
  const [correctingId, setCorrectingId] = useState<string | null>(correcting?.id ?? null);
  // Once it is replaced, or no longer the person's to correct, the line about it goes.
  const correctingNow = mayIssue ? (replaceable.find((x) => x.id === correctingId) ?? null) : null;
  // The line naming it, and a copy saved from the page, only where a copy could still correct it: never a
  // relieving letter the person can only read, whose copy is about nobody (namesCorrecting()).
  const correctingLine = correctingNow && namesCorrecting({ aboutStaff: Boolean(view.staffId), canEdit }) ? correctingNow : null;
  // Everyone else who may edit a document sends it to be issued, unless it waits already, and
  // so does an issuer who may issue only some kinds (each kind has its own tick, migration 20261221230000).
  // A letter about a member of staff (a relieving letter) is never sent to be issued (L11).
  const issuesEveryKind = mayIssue && issueStart !== null && ISSUE_KINDS.every((k) => issueStart.kinds.includes(k));
  const maySend = canEdit && !issuesEveryKind && !view.isTemplate && !view.staffId;
  // Correct and Show family follow the copy's kind; a report card keeps the Section's own flow, as before.
  const issuesKind = (kind: string) => kind === "report_card" || (issueStart?.kinds as readonly string[] | undefined)?.includes(kind) === true;
  // Whoever may issue its kind, and did not send it, answers it.
  const answering = waiting !== null && mayIssue && !waiting.sentByMe && issueStart !== null && issueStart.kinds.includes(waiting.kind);
  // A note sent back says where the document stands until it is sent again, or issued after all.
  const sentBack =
    request.sentBack && !issued.some((x) => x.printedAt && Date.parse(x.printedAt) > Date.parse(request.sentBack!.at)) ? request.sentBack : null;

  /** Shows this version, if it is not the one on screen already. */
  const show = useCallback((versionNo: number, savedAt: string | null, body: unknown) => {
    if (versionNo !== screen.current.versionNo && body) handle.current?.setBody(body);
    screen.current = { versionNo, savedAt };
    setOnScreen(versionNo);
  }, []);

  const saving = useDocumentSaving({
    slug: school,
    documentId,
    versionNo: screen.current.versionNo,
    savedAt: screen.current.savedAt,
    active: mode === "editing",
    body: () => handle.current?.getBody() ?? null,
    onSaved: (versionNo, at) => {
      screen.current = { versionNo, savedAt: at.toISOString() };
      setOnScreen(versionNo);
    },
  });
  const stopReason = saving.state.kind === "stopped" ? saving.state.reason : null;
  // The newest saving line, for the bar's events, which outlive a render.
  const savingNow = useRef(saving);
  savingNow.current = saving;
  // While Rahat answers a question asked on this page, the words are held still.
  const [rahatAnswering, setRahatAnswering] = useState(false);

  // The Rahat bar on this page (rahat-writes.ts): before it asks, save and
  // hold the words still; once it answered, take in Rahat's version if it
  // changed the document, then let go.
  useEffect(() => {
    if (mode !== "editing") return;
    let holding = false;
    let alive = true;
    const takeRahatsVersion = async () => {
      const from = savingNow.current.seenVersion();
      const newest = await workspaceNewest(school, { documentId });
      if (!alive || !newest.ok || newest.value.versionNo <= from || !newest.value.body) return;
      const body = newest.value.body;
      if (!handle.current?.takeBody(body)) handle.current?.setBody(body);
      savingNow.current.adopt(from, newest.value.versionNo, newest.value.savedAt ? new Date(newest.value.savedAt) : new Date());
    };
    const onWriting = (event: Event) => {
      holding = true;
      handle.current?.hold(true);
      setRahatAnswering(true);
      (event as CustomEvent<WritingDetail>).detail?.waits.push(savingNow.current.saveNow());
    };
    const onWrote = (event: Event) => {
      if (!holding) return;
      holding = false;
      const changed = (event as CustomEvent<WroteDetail>).detail?.changed === true;
      void (changed ? takeRahatsVersion() : Promise.resolve())
        .catch(() => undefined)
        .finally(() => {
          if (holding || !alive) return;
          handle.current?.hold(false);
          setRahatAnswering(false);
        });
    };
    window.addEventListener(RAHAT_WRITING, onWriting);
    window.addEventListener(RAHAT_WROTE, onWrote);
    return () => {
      alive = false;
      window.removeEventListener(RAHAT_WRITING, onWriting);
      window.removeEventListener(RAHAT_WROTE, onWrote);
      handle.current?.hold(false);
      setRahatAnswering(false);
    };
  }, [mode, school, documentId]);

  /** Takes the lock (taking over after the question), shows the newest version, and starts saving as they type. */
  async function startEditing(takeOver: boolean) {
    setMode("opening");
    setProblem(null);
    setNews(null);
    setAskingTakeOver(false);
    // The last turn's last save and letting go come first.
    await saving.settled();
    const lock = await lockWorkspaceDocument(school, { documentId, takeOver });
    if (!lock.ok) {
      setMode("reading");
      if (lock.reason === "locked") {
        const newest = await workspaceNewest(school, { documentId });
        if (newest.ok) show(newest.value.versionNo, newest.value.savedAt, newest.value.body);
        setOtherEditor(newest.ok ? (newest.value.editingBy ?? SOMEONE) : SOMEONE);
      } else setProblem(lock.error);
      return;
    }
    const newest = await workspaceNewest(school, { documentId });
    if (!newest.ok) {
      void unlockWorkspaceDocument(school, { documentId });
      setMode("reading");
      setProblem(newest.error);
      return;
    }
    show(newest.value.versionNo, newest.value.savedAt, newest.value.body);
    setOtherEditor(null);
    setEdited(true);
    setMode("editing");
  }
  const start = useRef(startEditing);
  start.current = startEditing;

  // 4a: editing starts on opening, once the page is ready, unless a colleague is editing.
  const opened = useRef(false);
  useEffect(() => {
    if (!ready || opened.current) return;
    opened.current = true;
    if (canEdit && !firstEditor) void start.current(false);
  }, [ready, canEdit, firstEditor]);

  // Saving stopped on its own: after ten minutes without typing, back to
  // reading with Edit; after a refusal, the words wait for Save as a copy.
  useEffect(() => {
    if (mode !== "editing" || stopReason === null) return;
    setMode(stopReason === "idle" ? "reading" : "stopped");
    if (stopReason === "taken_over" || stopReason === "stale") {
      void workspaceNewest(school, { documentId }).then((newest) => {
        if (newest.ok) setOtherEditor(newest.value.editingBy);
      });
    }
  }, [mode, stopReason, school, documentId]);

  // 3a: while a colleague edits, follow their saves, and notice when they finish.
  useEffect(() => {
    if (mode !== "reading" || !otherEditor) return;
    const timer = setInterval(async () => {
      const newest = await workspaceNewest(school, { documentId });
      if (!newest.ok) {
        if (newest.reason === "not_found") setProblem(newest.error);
        return;
      }
      show(newest.value.versionNo, newest.value.savedAt, newest.value.body);
      setOtherEditor(newest.value.editingBy);
    }, FOLLOW_EVERY_MS);
    return () => clearInterval(timer);
  }, [mode, otherEditor, school, documentId, show]);

  async function run(key: string, work: () => Promise<void>) {
    setBusy(key);
    setProblem(null);
    try {
      await work();
    } finally {
      setBusy(null);
    }
  }

  const keepAsCopy = () =>
    run("copy", async () => {
      const made = await saveWorkspaceDocumentAsCopy(school, { documentId, body: handle.current?.getBody() ?? blank, title: view.title });
      if (made.ok) setCopyId(made.value);
      else setProblem(made.error);
    });

  /** Save as a template: what is on screen is saved first, then kept as a template in My documents. */
  const keepAsTemplate = () =>
    run("template", async () => {
      // Words that could not be saved would be missing from the template: the saving line says why.
      if (mode === "editing" && !(await saving.saveNow())) return;
      const made = await saveWorkspaceDocumentAsTemplate(school, { documentId });
      if (made.ok) setTemplateId(made.value);
      else setProblem(made.error);
    });

  /**
   * The school's slide template: what is on screen is saved first, since staff start from its
   * newest version; or it stops being the template, and staff no longer see it under New presentation.
   */
  const chooseSchoolTemplate = (on: boolean) =>
    run("school-template", async () => {
      if (on && mode === "editing" && !(await saving.saveNow())) return;
      const done = await setSchoolSlidesTemplateTo(school, { documentId, on });
      if (done.ok) setSchoolTemplate(on);
      else setProblem(done.error);
    });

  /** After the person's words are kept as a copy: the newest version in place of them. */
  const showNewest = () =>
    run("newest", async () => {
      const newest = await workspaceNewest(school, { documentId });
      if (!newest.ok) {
        setProblem(newest.error);
        return;
      }
      handle.current?.setBody(newest.value.body ?? blank);
      screen.current = { versionNo: newest.value.versionNo, savedAt: newest.value.savedAt };
      setOnScreen(newest.value.versionNo);
      setOtherEditor(newest.value.editingBy);
      setCopyId(null);
      setMode("reading");
    });

  const look = (entry: VersionEntry) =>
    run(`look-${entry.versionNo}`, async () => {
      const read = await workspaceVersion(school, { documentId, versionNo: entry.versionNo });
      if (read.ok) setLooking({ entry, body: read.value });
      else setProblem(read.error);
    });

  /** The version looked at becomes the newest; the one it replaces stays in Versions. */
  const bringBack = () =>
    run("bring", async () => {
      if (!looking) return;
      handle.current?.setBody(looking.body);
      saving.changed();
      setLooking(null);
      if (await saving.saveNow()) setNews(w.broughtBack);
    });

  const putBack = () =>
    run("restore", async () => {
      const done = await restoreWorkspaceDocument(school, { documentId });
      if (!done.ok) setProblem(done.error);
    });

  /**
   * The original file, when its upload's page is not the person's to open (a colleague's file,
   * shared only as the document made from it): saved under its own name, the page staying where it
   * is, since a browser cannot show a Word, Excel or PowerPoint file in a tab of its own (#813).
   */
  const saveOriginal = () =>
    run("file", async () => {
      if (!view.file) return;
      const link = await workspaceFileLink(school, { fileId: view.file.id, download: true });
      if (!link.ok) {
        setProblem(link.error);
        return;
      }
      const save = document.createElement("a");
      save.href = link.value;
      save.rel = "noopener";
      save.click();
    });

  /**
   * Before sending: the newest words saved and this turn of editing ended,
   * since a document waiting to be issued stays exactly as sent. Answers
   * whether they are saved; nothing is sent otherwise.
   */
  async function saveAndStopEditing(): Promise<boolean> {
    if (mode === "opening") return false;
    if (mode !== "editing") return true;
    if (!(await saving.saveNow())) return false;
    await saving.finish();
    setMode("reading");
    return true;
  }

  /** Takes back a document waiting to be issued, after the question; editing starts again at once. */
  const takeBack = () =>
    run("take-back", async () => {
      if (!waiting) return;
      const done = await takeBackIssueRequest(school, { requestId: waiting.id, documentId });
      setAskingTakeBack(false);
      if (!done.ok) {
        setProblem(done.error);
        return;
      }
      if (mayEdit) await startEditing(false);
    });

  /** Sends a waiting document back to its sender with a note on what to change. */
  const sendBack = () =>
    run("send-back", async () => {
      if (!waiting) return;
      const done = await sendBackIssueRequest(school, { requestId: waiting.id, documentId, reply });
      if (!done.ok) {
        setProblem(done.error);
        return;
      }
      setSendingBack(false);
      setReply("");
      closeIssue();
    });

  /** "Correct it" on an issued copy: the next Issue replaces it; editing starts when the person may edit. */
  const startCorrecting = (issueId: string) => {
    setCorrectingId(issueId);
    setProblem(null);
    if (canEdit && mode === "reading" && !otherEditor) void startEditing(false);
  };

  /** Shows an issued document about a child to the family, after the question. */
  const showToFamily = (issueId: string, studentId: string | null) =>
    run(`show-${issueId}`, async () => {
      const done = await showIssuedDocumentToFamily(school, { issueId, documentId, studentId });
      setAskingShow(null);
      if (!done.ok) setProblem(done.error);
    });

  const highlights = useMemo<Highlight[]>(
    () =>
      view.comments
        .filter((c) => c.parentId === null && !c.resolved && c.anchor.quote)
        .map((c) => ({ id: c.id, quote: c.anchor.quote as string, ...(c.anchor.block ? { block: c.anchor.block } : {}) })),
    [view.comments],
  );

  const onReady = useCallback((h: EditorHandle) => {
    editorFocus.current = () => h.focus();
    handle.current = {
      getBody: () => h.getBody(),
      setBody: (body) => h.setBody(body as Body),
      takeBody: (body) => h.takeBody(body as Body),
      hold: (on) => h.hold(on),
      selection: () => h.selection(),
    };
    setReady(true);
  }, []);

  const onSheetReady = useCallback((h: SheetHandle | SlidesHandle) => {
    handle.current = h;
    setReady(true);
  }, []);

  // The cells each open comment is about, marked on the sheet; for a presentation, the slides.
  const commentedCells = useMemo(
    () => view.comments.filter((c) => c.parentId === null && !c.resolved && c.anchor.block).map((c) => c.anchor.block as string),
    [view.comments],
  );

  // A colleague picked with "@": asked about only when they cannot open it yet, by what the Share box lists.
  const sharedWith = useMemo(() => view.shares.map((x) => x.userId), [view.shares]);
  const mention = useMemo(
    () =>
      isDocument && !deleted && mentionable.length > 0
        ? {
            people: mentionable,
            label: w.mentionList,
            onPick: (person: Colleague) => {
              const next = afterMention({ personId: person.userId, ownerId: view.ownerId, isOwner: view.access === "own", sharedWith });
              setMentionAsk(next === "none" ? null : { kind: next, userId: person.userId, name: person.name });
            },
          }
        : undefined,
    [isDocument, deleted, mentionable, view.ownerId, view.access, sharedWith],
  );
  const closeMentionAsk = (shared: string | null) => {
    setMentionAsk(null);
    if (shared) setMentionShared(shared);
    editorFocus.current?.();
  };
  // "Shared with Ritu Sharma." stays a few seconds where the question was.
  useEffect(() => {
    if (!mentionShared) return;
    const t = window.setTimeout(() => setMentionShared(null), 6000);
    return () => window.clearTimeout(t);
  }, [mentionShared]);

  const closeShare = () => {
    setShareOpen(false);
    // The list's Share opened it: the address goes back to the plain page.
    if (window.location.search) window.history.replaceState(null, "", `/${school}/workspace/${documentId}`);
  };

  // "Issue" from Waiting for you opened Issue at once: the address goes back to the plain
  // page straight away. Not when Issue closes: changing the address while an
  // action's refreshed page is on its way kept the page from redrawing after
  // Send back and Issue.
  useEffect(() => {
    if (openIssue && new URLSearchParams(window.location.search).get("issue") === "1") {
      window.history.replaceState(null, "", `/${school}/workspace/${documentId}`);
    }
  }, [openIssue, school, documentId]);

  const closeIssue = () => setIssuing(false);

  const reqWhen = (iso: string) => inSentence(whenInWords(iso));

  return (
    // A container, so the page and its Comments column below split by the room they have (#674).
    <div className="@container flex flex-col gap-5">
      <Link
        href={`/${school}/workspace`}
        className="inline-flex w-fit min-h-[44px] items-center gap-2 text-[15px] font-medium text-primary hover:text-primary-hover focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2"
      >
        <ArrowLeft aria-hidden="true" className="size-4" />
        {w.back}
      </Link>

      {/* The buttons keep their place beside the title whatever the line under it says. The title's side takes the room left
          and wraps its words, breaking a name with no spaces such as "Annual_Exam_Timetable_Class_8" anywhere, so a long line under
          it or a change of saving words never moves the buttons, or the page below them, up or down (issue #814). */}
      <div className="flex items-start justify-between gap-4">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          {renaming ? (
            <form
              className="flex flex-wrap items-center gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                const title = String(new FormData(e.currentTarget).get("title") ?? "");
                void run("rename", async () => {
                  const done = await renameWorkspaceDocument(school, { documentId, title });
                  if (done.ok) setRenaming(false);
                  else setProblem(done.error);
                });
              }}
            >
              <label htmlFor="document-title" className="sr-only">
                {w.renameLabel}
              </label>
              <input
                id="document-title"
                name="title"
                defaultValue={view.title}
                maxLength={TITLE_MAX}
                autoFocus
                className="min-h-[44px] min-w-[20rem] rounded-md border border-edge bg-bg px-3 text-[22px] font-semibold text-text focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2"
              />
              <Button type="submit" busy={busy === "rename"}>
                {w.saveName}
              </Button>
              <button type="button" className={QUIET_BUTTON} onClick={() => setRenaming(false)}>
                {w.cancel}
              </button>
            </form>
          ) : (
            <div className="flex flex-wrap items-baseline gap-x-3">
              <h1 className="font-heading text-[26px] font-semibold leading-[1.2] tracking-tight text-text [overflow-wrap:anywhere]">{view.title}</h1>
              {mayEdit && !deleted && !waiting ? (
                <button type="button" className={QUIET_BUTTON} onClick={() => setRenaming(true)}>
                  {w.rename}
                </button>
              ) : null}
            </div>
          )}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[15px] text-muted">
            {mode === "opening" ? <p role="status">{w.opening}</p> : null}
            {mode === "editing" ? (
              <>
                {savingNeedsYou(saving.state) ? null : <SavingStatus state={saving.state} />}
                <p>{rahatAnswering ? w.rahatAnswering : w.youEdit}</p>
              </>
            ) : null}
            {mode === "reading" && edited && !savingNeedsYou(saving.state) ? <SavingStatus state={saving.state} /> : null}
            {mode === "reading" && isRahatFile && !mayEdit && !deleted && !waiting ? <p>{w.viewOnly}</p> : null}
            {isRahatFile && view.file ? (
              <p className="flex flex-wrap items-center gap-x-2">
                <span className="[overflow-wrap:anywhere]">{FILE_WORDS.madeFrom(view.file.name, view.file.contentType)}</span>
                {originalId ? (
                  // A link inside the app, as the template and copy links are: leaving saves what is left and lets go of the lock.
                  <Link href={`/${school}/workspace/${originalId}`} className="font-medium text-primary underline-offset-4 hover:underline">
                    {FILE_WORDS.openOriginal}
                  </Link>
                ) : (
                  <button type="button" className="font-medium text-primary underline-offset-4 hover:underline" onClick={saveOriginal}>
                    {FILE_WORDS.saveOriginal}
                  </button>
                )}
              </p>
            ) : null}
            {fromLeaver ? (
              <p className="flex flex-wrap items-baseline gap-x-2">
                <span className="inline-flex items-center rounded-[6px] border border-primary px-2 text-[14px] font-semibold leading-[1.5] text-primary">
                  {WORKING_FILES_WORDS.rahatTag}
                </span>
                <span className="text-text [overflow-wrap:anywhere]">{fromLeaver.line}</span>
                {fromLeaver.reason ? <span>{fromLeaver.reason}</span> : null}
              </p>
            ) : null}
          </div>
        </div>

        <div className="flex max-w-[60%] shrink-0 flex-wrap items-center justify-end gap-2">
          {isRahatFile && !deleted ? (
            <DownloadMenu
              schoolId={view.schoolId}
              documentId={documentId}
              kinds={downloadsFor(view.kind)}
              tabInView={() => handle.current?.tabInView?.()}
              saveFirst={() => (mode === "editing" ? saving.saveNow() : Promise.resolve())}
              onProblem={setProblem}
            />
          ) : null}
          {isDocument && !deleted && !view.isTemplate && mode !== "stopped" ? (
            <Button type="button" variant="secondary" busy={busy === "template"} onClick={keepAsTemplate}>
              {w.saveAsTemplate}
            </Button>
          ) : null}
          {slidesTemplate?.mayChoose && !schoolTemplate && !deleted && mode !== "stopped" ? (
            <Button type="button" variant="secondary" busy={busy === "school-template"} title={w.makeSlidesTemplateHint} onClick={() => chooseSchoolTemplate(true)}>
              {w.makeSlidesTemplate}
            </Button>
          ) : null}
          {view.access === "own" && !deleted ? (
            <Button type="button" variant="secondary" onClick={() => setShareOpen(true)}>
              {w.share}
            </Button>
          ) : null}
          {/* The button stays while the panel is open, so the row beside the title keeps its place. */}
          {/* While a request waits, only someone who issues its kind may issue the document (20261221230000). */}
          {mayIssue && issueStart && mode !== "stopped" && !collecting && (waiting === null || answering) ? (
            <Button
              type="button"
              variant="secondary"
              aria-expanded={issuing}
              onClick={() => {
                setIssuing(true);
                setSending(false);
                setLooking(null);
                setNews(null);
              }}
            >
              {ISSUE_WORDS.issue}
            </Button>
          ) : null}
          {maySend && issueStart && mode !== "stopped" ? (
            <Button
              type="button"
              variant="secondary"
              aria-expanded={sending}
              disabled={mode === "opening"}
              onClick={() => {
                setSending(true);
                setIssuing(false);
                setLooking(null);
                setNews(null);
              }}
            >
              {REQUEST_WORDS.send}
            </Button>
          ) : null}
          {mode === "editing" ? (
            <Button type="button" variant="secondary" onClick={() => setMode("reading")}>
              {w.doneEditing}
            </Button>
          ) : null}
          {mode === "reading" && canEdit && !otherEditor ? (
            <Button type="button" onClick={() => void startEditing(false)}>
              {w.edit}
            </Button>
          ) : null}
          {(mode === "stopped" && !copyId) || (mode === "reading" && isRahatFile && !mayEdit && !deleted && !copyId) ? (
            <Button type="button" variant={mode === "stopped" ? "primary" : "secondary"} busy={busy === "copy"} onClick={keepAsCopy}>
              {w.saveAsCopy}
            </Button>
          ) : null}
        </div>
      </div>

      {/* A refusal sits under the header, full width, so the buttons beside the title keep their place. */}
      {(mode === "stopped" && !copyId) || ((mode === "editing" || (mode === "reading" && edited)) && savingNeedsYou(saving.state)) ? (
        <SavingStatus state={saving.state} />
      ) : null}

      {deleted ? (
        <div className={`${BANNER} bg-surface text-text`}>
          <p>{view.access === "own" ? w.deletedBanner : w.deletedNotYours}</p>
          {view.access === "own" ? (
            <Button type="button" variant="secondary" busy={busy === "restore"} onClick={putBack}>
              {w.restore}
            </Button>
          ) : null}
        </div>
      ) : null}

      {otherEditor && mode !== "editing" && mode !== "opening" ? (
        <div className={`${BANNER} bg-primary-tint text-text`}>
          {askingTakeOver ? (
            <>
              <p className="min-w-0 flex-1">{w.takeOverSure(otherEditor)}</p>
              <div className="flex flex-wrap gap-2">
                <Button type="button" onClick={() => void startEditing(true)}>
                  {w.takeOverYes}
                </Button>
                <button type="button" className={QUIET_BUTTON} onClick={() => setAskingTakeOver(false)}>
                  {w.cancel}
                </button>
              </div>
            </>
          ) : (
            <>
              <p className="min-w-0 flex-1">{w.editingNow(otherEditor)}</p>
              {canEdit && mode === "reading" ? (
                <Button type="button" variant="secondary" onClick={() => setAskingTakeOver(true)}>
                  {w.takeOver}
                </Button>
              ) : null}
            </>
          )}
        </div>
      ) : null}

      {waiting ? (
        <div className={`${BANNER} bg-primary-tint text-text`}>
          <div className="min-w-0 flex-1">
            <p>
              {answering
                ? REQUEST_WORDS.forIssuer(waiting.sentByName, reqWhen(waiting.sentAt))
                : waiting.sentByMe
                  ? REQUEST_WORDS.waitingMine(reqWhen(waiting.sentAt))
                  : REQUEST_WORDS.waitingOther(waiting.sentByName, reqWhen(waiting.sentAt))}
            </p>
            {waiting.note ? <p className="whitespace-pre-line text-muted">{REQUEST_WORDS.quoted(waiting.note)}</p> : null}
          </div>
          {answering && !sendingBack ? (
            <Button type="button" variant="secondary" onClick={() => setSendingBack(true)}>
              {REQUEST_WORDS.sendBack}
            </Button>
          ) : null}
          {!answering && request.mayTakeBack && !askingTakeBack ? (
            <Button type="button" variant="secondary" onClick={() => setAskingTakeBack(true)}>
              {REQUEST_WORDS.takeBack}
            </Button>
          ) : null}
          {/* The question and the note take a row of their own, so the line above keeps its width. */}
          {askingTakeBack && !answering ? (
            <div className="flex basis-full flex-wrap items-center gap-2 border-t border-border pt-2">
              <p className="min-w-0 flex-1">{REQUEST_WORDS.takeBackSure}</p>
              <Button type="button" busy={busy === "take-back"} onClick={() => void takeBack()}>
                {REQUEST_WORDS.takeBackYes}
              </Button>
              <button type="button" className={QUIET_BUTTON} onClick={() => setAskingTakeBack(false)}>
                {REQUEST_WORDS.cancel}
              </button>
            </div>
          ) : null}
          {answering && sendingBack ? (
            <form
              className="flex basis-full flex-col gap-3 border-t border-border pt-3"
              onSubmit={(e) => {
                e.preventDefault();
                void sendBack();
              }}
            >
              <TextAreaField
                id="send-back-note"
                label={REQUEST_WORDS.sendBackLabel}
                hint={REQUEST_WORDS.sendBackHint}
                value={reply}
                rows={3}
                maxLength={REQUEST_NOTE_MAX}
                onChange={(e) => setReply(e.target.value)}
                disabled={busy === "send-back"}
                autoFocus
              />
              <div className="flex flex-wrap items-center gap-2">
                <Button type="submit" busy={busy === "send-back"} disabled={reply.trim().length === 0}>
                  {REQUEST_WORDS.sendBackYes}
                </Button>
                <button
                  type="button"
                  className={QUIET_BUTTON}
                  onClick={() => {
                    setSendingBack(false);
                    setReply("");
                  }}
                >
                  {REQUEST_WORDS.cancel}
                </button>
              </div>
            </form>
          ) : null}
        </div>
      ) : null}

      {sentBack && !waiting ? (
        <div className={`${BANNER} bg-surface text-text`}>
          <div className="min-w-0 flex-1">
            <p className="font-medium">
              {sentBack.byMe ? REQUEST_WORDS.sentBackByYou(reqWhen(sentBack.at)) : REQUEST_WORDS.sentBack(sentBack.byName, reqWhen(sentBack.at))}
            </p>
            <p className="whitespace-pre-line">{REQUEST_WORDS.quoted(sentBack.reply)}</p>
            {maySend && !sentBack.byMe ? <p className="text-muted">{REQUEST_WORDS.sentBackHint}</p> : null}
          </div>
        </div>
      ) : null}

      {view.isTemplate && !deleted ? (
        <div className={`${BANNER} bg-surface text-text`}>
          <p>{w.templateBanner}</p>
        </div>
      ) : null}

      {schoolTemplate && isSlides && !deleted ? (
        <div className={`${BANNER} bg-surface text-text`}>
          <p className="min-w-0 flex-1">{w.slidesTemplateBanner}</p>
          {slidesTemplate?.mayChoose ? (
            <Button type="button" variant="secondary" busy={busy === "school-template"} onClick={() => chooseSchoolTemplate(false)}>
              {w.stopSlidesTemplate}
            </Button>
          ) : null}
        </div>
      ) : null}

      {correctingLine ? (
        <div role="status" className={`${BANNER} bg-primary-tint text-text`}>
          <p className="min-w-0 flex-1">
            {canEdit ? ISSUE_WORDS.correcting(correctingLine.number) : ISSUE_WORDS.correctingReadOnly(correctingLine.number)}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            {canEdit ? (
              <Button type="button" variant="secondary" onClick={() => setIssuing(true)}>
                {ISSUE_WORDS.issue}
              </Button>
            ) : isDocument && !deleted && !copyId ? (
              <Button type="button" variant="secondary" busy={busy === "copy"} onClick={keepAsCopy}>
                {ISSUE_WORDS.saveCopyToCorrect}
              </Button>
            ) : null}
            <button type="button" className={QUIET_BUTTON} onClick={() => setCorrectingId(null)}>
              {ISSUE_WORDS.cancel}
            </button>
          </div>
        </div>
      ) : null}

      {collecting?.signing ? (
        <div role="status" className={`${BANNER} bg-primary-tint text-text`}>
          <p className="min-w-0 flex-1">{SIGNING_SCREEN_WORDS.collecting(collecting.number, collecting.signing.signed, collecting.signing.of)}</p>
          {/* A plain link: Next.js 15.5 stalls its Link on long pages (#252). */}
          <a href={`/${school}/signing/${collecting.signing.id}`} className={`${QUIET_BUTTON} underline underline-offset-4`}>
            {SIGNING_SCREEN_WORDS.openSigning}
          </a>
        </div>
      ) : null}

      {issued.map((entry) => (
        <div key={entry.id} className={`${BANNER} bg-surface text-text`}>
          <div className="min-w-0 flex-1">
            <p className={entry.replacedBy ? "font-medium text-muted" : "font-medium"}>
              {ISSUE_WORDS.issued(entry.number, dayInWords(entry.issuedOn) ?? entry.issuedOn, entry.issuedByName)}
            </p>
            <p className="text-muted">
              {entry.replacedBy ? `${ISSUE_WORDS.replacedBy(entry.replacedBy)} ` : ""}
              {entry.childName ? ISSUE_WORDS.filedOn(entry.childName) : ISSUE_WORDS.filedSchool}
              {entry.studentId ? ` ${entry.shownToFamily ? ISSUE_WORDS.shown : ISSUE_WORDS.notShown}` : ""}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <a href={`/api/issued/${entry.id}/pdf?school=${view.schoolId}`} className={`${QUIET_BUTTON} underline underline-offset-4`}>
              {ISSUE_WORDS.download}
            </a>
            {/* Only where the line Correct opens is shown (correctingLine), or the button would do nothing. */}
            {mayIssue && issuesKind(entry.kind) && !entry.replacedBy && correctingNow?.id !== entry.id && namesCorrecting({ aboutStaff: Boolean(view.staffId), canEdit }) ? (
              <Button type="button" variant="secondary" onClick={() => startCorrecting(entry.id)}>
                {ISSUE_WORDS.correct}
              </Button>
            ) : null}
            {mayIssue && issuesKind(entry.kind) && entry.studentId && !entry.shownToFamily && entry.kind !== "report_card" && askingShow !== entry.id ? (
              <Button type="button" variant="secondary" onClick={() => setAskingShow(entry.id)}>
                {ISSUE_WORDS.showFamily}
              </Button>
            ) : null}
          </div>
          {/* The question takes a row of its own, so the line above keeps its width and its Download. */}
          {askingShow === entry.id ? (
            <div className="flex basis-full flex-wrap items-center gap-2 border-t border-border pt-2">
              <p className="min-w-0 flex-1">{ISSUE_WORDS.showFamilySure}</p>
              <Button type="button" busy={busy === `show-${entry.id}`} onClick={() => void showToFamily(entry.id, entry.studentId)}>
                {ISSUE_WORDS.showFamilyYes}
              </Button>
              <button type="button" className={QUIET_BUTTON} onClick={() => setAskingShow(null)}>
                {ISSUE_WORDS.cancel}
              </button>
            </div>
          ) : null}
        </div>
      ))}

      {templateId ? (
        <div role="status" className={`${BANNER} bg-surface text-text`}>
          <p>{w.templateSaved}</p>
          <Link href={`/${school}/workspace/${templateId}`} className={`${QUIET_BUTTON} underline underline-offset-4`}>
            {w.openTemplate}
          </Link>
        </div>
      ) : null}

      {copyId ? (
        <div role="status" className={`${BANNER} bg-surface text-text`}>
          <p>{w.copySaved}</p>
          <div className="flex flex-wrap gap-2">
            {/* Saved to correct an issued copy: the copy opens with that copy named, so its Issue replaces it. */}
            <Link
              href={`/${school}/workspace/${copyId}${correctingLine ? `?correct=${correctingLine.id}` : ""}`}
              className={`${QUIET_BUTTON} underline underline-offset-4`}
            >
              {w.openCopy}
            </Link>
            {mode === "stopped" && stopReason !== "gone" ? (
              <Button type="button" variant="secondary" busy={busy === "newest"} onClick={showNewest}>
                {w.showNewest}
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}

      {problem ? (
        <p role="alert" className="rounded-md bg-error px-4 py-3 text-[15px] text-on-error">
          {problem}
        </p>
      ) : null}
      {news ? (
        <p role="status" className="rounded-md bg-surface px-4 py-3 text-[15px] text-text">
          {news}
        </p>
      ) : null}

      {/* Split by the room the page has, not by the window's width: with Rahat's panel open on a laptop
          the Comments move below the A4 page, which keeps a readable width (#674). A presentation needs
          more room beside its slides list, so on a laptop its Comments and Versions sit below the slide,
          which is then about twice as wide (the slides plan, pull request 3). */}
      <div
        className={`grid gap-6 ${
          isSlides
            ? "@min-[84rem]:grid-cols-[minmax(0,1fr)_22rem]"
            : "@min-[60rem]:grid-cols-[minmax(0,1fr)_22rem] @min-[70rem]:grid-cols-[minmax(0,1fr)_26rem]"
        }`}
      >
        <div className="min-w-0">
          {isRahatFile ? (
            <>
              {looking ? (
                <div className="flex flex-col gap-4">
                  <div className={`${BANNER} bg-primary-tint text-text`}>
                    <p className="min-w-0 flex-1">{w.lookingAt(whenInWords(looking.entry.savedAt), looking.entry.name)}</p>
                    <div className="flex flex-wrap gap-2">
                      {mode === "editing" ? (
                        <Button type="button" busy={busy === "bring"} onClick={bringBack}>
                          {w.bringBack}
                        </Button>
                      ) : null}
                      <Button type="button" variant="secondary" onClick={() => setLooking(null)}>
                        {w.backToNewest}
                      </Button>
                    </div>
                  </div>
                  {isSheet ? (
                    <SheetGrid
                      key={looking.entry.versionNo}
                      body={looking.body}
                      editable={false}
                      label={`${view.title}, ${w.lookingAt(whenInWords(looking.entry.savedAt), looking.entry.name)}`}
                    />
                  ) : isSlides ? (
                    <SlidesEditor
                      key={looking.entry.versionNo}
                      body={looking.body}
                      editable={false}
                      font={fontStack(font)}
                      headingColour={headingColour}
                      brand={slidesBrand}
                      pictures={slidePicturesShown}
                      label={`${view.title}, ${w.lookingAt(whenInWords(looking.entry.savedAt), looking.entry.name)}`}
                    />
                  ) : (
                    <RahatEditor
                      key={looking.entry.versionNo}
                      body={looking.body as Body}
                      editable={false}
                      font={font}
                      letterhead={letterhead}
                      label={`${view.title}, ${w.lookingAt(whenInWords(looking.entry.savedAt), looking.entry.name)}`}
                    />
                  )}
                </div>
              ) : null}
              {/* The page itself stays open under an older version, so saving carries on. */}
              <div hidden={looking !== null}>
                {isSheet ? (
                  <SheetGrid
                    body={view.body}
                    editable={mode === "editing"}
                    label={view.title}
                    onChange={saving.changed}
                    onReady={onSheetReady}
                    commented={commentedCells}
                  />
                ) : isSlides ? (
                  <SlidesEditor
                    body={view.body}
                    editable={mode === "editing"}
                    font={fontStack(font)}
                    headingColour={headingColour}
                    brand={slidesBrand}
                    pictures={mode === "editing" ? slidePictures : slidePicturesShown}
                    charts={mode === "editing" ? slideCharts : null}
                    label={view.title}
                    onChange={saving.changed}
                    onReady={onSheetReady}
                    commented={commentedCells}
                  />
                ) : (
                  <>
                    <RahatEditor
                      body={(view.body ?? EMPTY_BODY) as Body}
                      editable={mode === "editing"}
                      font={font}
                      letterhead={letterhead}
                      label={view.title}
                      onChange={saving.changed}
                      highlights={highlights}
                      onReady={onReady}
                      mention={mention}
                    />
                    {mentionAsk && mode === "editing" ? (
                      // Right after the page, so Tab from the page reaches it (it never takes the keyboard itself).
                      // Keyed by the person, so a card for a second colleague starts afresh at Can view, never with the last one's choice.
                      <MentionShareAsk key={mentionAsk.userId} school={school} documentId={documentId} ownerName={view.ownerName} ask={mentionAsk} onClose={closeMentionAsk} />
                    ) : null}
                  </>
                )}
              </div>
            </>
          ) : view.file ? (
            <FileView
              school={school}
              schoolId={view.schoolId}
              documentId={documentId}
              file={view.file}
              mine={view.access === "own"}
              deleted={deleted}
              font={font}
              onProblem={setProblem}
            />
          ) : null}
        </div>

        {issuing && issueStart && !collecting ? (
          <IssuePanel
            key="issue"
            school={school}
            documentId={documentId}
            title={waiting?.title ?? view.title}
            start={issueStart}
            sent={waiting ? { kind: waiting.kind } : null}
            replaceable={replaceable}
            correcting={correctingNow?.id ?? null}
            signers={signers}
            me={me}
            suggested={signingSuggestion}
            saveFirst={() => (mode === "editing" ? saving.saveNow() : Promise.resolve(true))}
            saveAndStop={saveAndStopEditing}
            onSentForSigning={(signingId) => window.location.assign(`/${school}/signing/${signingId}`)}
            onClose={closeIssue}
            onIssued={(done) => {
              closeIssue();
              // The issued line above the page says the rest; it arrives with the refreshed page.
              if (done.warning) setProblem(done.warning);
              if (done.emailNote) setNews(done.emailNote);
            }}
          />
        ) : sending && maySend && issueStart ? (
          <IssuePanel
            key="send"
            school={school}
            documentId={documentId}
            mode="send"
            title={view.title}
            note={requestNote}
            start={issueStart}
            saveFirst={saveAndStopEditing}
            onClose={() => setSending(false)}
            // The banner above the page, with the refreshed page, says it waits as sent.
            onSent={() => setSending(false)}
          />
        ) : (
          <SidePanel
            school={school}
            documentId={documentId}
            me={me}
            comments={view.comments}
            canComment={!deleted}
            canResolveAny={mayEdit}
            selection={() => handle.current?.selection() ?? null}
            versions={isRahatFile ? versions : null}
            kind={isSheet ? "sheet" : isSlides ? "slides" : "document"}
            onScreen={onScreen}
            lookingAt={looking?.entry.versionNo ?? null}
            editing={mode === "editing"}
            onLook={look}
            nameVersion={(name) => saving.saveNow(name)}
          />
        )}
      </div>

      {/* "Shared with Ritu Sharma." where the question was (the question itself sits after the page, above). */}
      {mentionShared && !(mentionAsk && mode === "editing") ? (
        <p
          role="status"
          className="fixed bottom-6 left-1/2 z-40 w-[min(560px,calc(100vw-2rem))] -translate-x-1/2 rounded-md border border-border bg-bg px-4 py-3 text-[15px] text-text shadow-[0_12px_32px_rgba(42,21,24,0.14)] [overflow-wrap:anywhere]"
        >
          {w.mentionShared(mentionShared)}
        </p>
      ) : null}

      {view.access === "own" && !deleted ? (
        <ShareDialog
          school={school}
          documentId={documentId}
          title={view.title}
          shares={view.shares}
          candidates={candidates}
          open={shareOpen}
          onClose={closeShare}
        />
      ) : null}
    </div>
  );
}
