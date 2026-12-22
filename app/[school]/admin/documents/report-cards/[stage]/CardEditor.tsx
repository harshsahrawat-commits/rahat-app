"use client";

/**
 * One stage's report card, for the admin (the documents' core, pull request
 * 7, part 2): the A4 page beside a panel of what can be done with it.
 *
 * - Rahat's card, or the card in use: Make changes opens a draft of it;
 *   Use card puts Rahat's card in use as it is.
 * - A draft: the page can be changed and is saved as the admin types; Put a
 *   record here, in the editor's toolbar, puts one of Rahat's records where
 *   the cursor is (RecordPicker); Use changes asks once, then
 *   makes it the card in use; Reset card asks once.
 * - An earlier version: Use again.
 *
 * - Any of these: Show Rahat your card reads the school's own card into a
 *   new draft (pull request 8, SchoolCardUpload). On such a draft, For you
 *   to place lists what Rahat could not place; each place is settled with
 *   Done, and the draft can be put in use once none is left.
 * - A version made from the school's own card opens beside that card (pull
 *   request 9, the owner's answer 1a of 3 November 2026): the card on the
 *   left (ExamplePane), the page on the right, what can be done in a band
 *   above them, and the side menu folded and School set-up's list set aside
 *   meanwhile (useWidePage), so both fit on a 1440-pixel laptop at about
 *   three quarters of their size; with less room than that (Rahat's side
 *   panel open) the card goes above the page. Each place still to settle is
 *   marked on the page, and pressing it in For you to place brings it into
 *   view.
 * - While Rahat's side panel is open the page asks for the whole screen in
 *   the same way, so the A4 page stays readable beside the panel (#674).
 *
 * One of the school's other documents ("Show Rahat your document") opens
 * here the same way (target "document"): its versions, its draft, its own
 * document beside the page, and the page filled in for a child, or with the
 * school's records alone when it names no child. It has no Rahat-made
 * version, so neither Use card nor Reset card.
 *
 * The admin can also tell the Rahat bar what to change (lib/agent/tools/
 * layouts.ts): Rahat changes only the draft, made from the version in use
 * when there is none, and this page saves first, holds still while Rahat
 * answers, then shows the change as one step Ctrl+Z takes back
 * (lib/documents/rahat-writes.ts).
 *
 * Every version is kept and listed under Versions (decision 7). The actions
 * refresh School set-up's pages themselves, so the page redraws with the
 * change (useSetupAction). This component stays on screen through that
 * redraw, so the line saying what was done stays too; only the editor starts
 * afresh when another version is shown.
 *
 * The panel sits beside the page when there is room for both with the page
 * drawn near its full size, and above it otherwise: on a 1440-pixel laptop,
 * School set-up's own list and the side menu leave too little room for the
 * page beside a panel (the Mac check of 2 November 2026). Saving is reported
 * in the editor's toolbar, which stays on screen.
 */

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useRahatPanelOpen, useWidePage } from "@/components/app/wide-page";
import RahatEditor, { type EditorHandle } from "@/components/documents/editor/RahatEditor";
import {
  activateReportCard,
  chooseRahatsReportCard,
  putRahatsCardBack,
  readLayoutDraft,
  type saveReportCardDraft,
  startReportCardChanges,
} from "@/app/actions/setup-layouts";
import { activateSchoolDocument, startSchoolDocumentChanges } from "@/app/actions/setup-school-documents";
import type { CardTermChoice } from "@/lib/documents/card-records";
import type { PlaceMark } from "@/lib/documents/editor/places";
import type { Unplaced } from "@/lib/documents/example-layout";
import type { GradeBand } from "@/lib/documents/card-marks";
import { fieldFor, fieldsIn, layoutNeeds } from "@/lib/documents/fields";
import type { DocumentFont } from "@/lib/documents/fonts";
import { hpcLayoutBody, type HpcStage } from "@/lib/documents/hpc";
import type { LayoutSource, LayoutStatus } from "@/lib/documents/layouts";
import { sendFromEditor } from "@/lib/documents/leaving-send";
import type { LetterheadView } from "@/lib/documents/look";
import { RAHAT_WRITING, RAHAT_WROTE, type WritingDetail, type WroteDetail } from "@/lib/documents/rahat-writes";
import type { SchoolDocumentKind } from "@/lib/documents/school-documents";
import type { Json } from "@/lib/supabase/database.types";
import { PrimaryButton, SecondaryButton, TextButton } from "../../../ui/buttons";
import { useSetupAction } from "../../../ui/useSetupAction";
import { documentsCopy } from "../../copy";
import ExamplePane from "../../ExamplePane";
import CardFill from "./CardFill";
import GradeBands from "./GradeBands";
import RecordPicker from "./RecordPicker";
import SchoolCardUpload from "./SchoolCardUpload";

type Body = Parameters<EditorHandle["setBody"]>[0];

export type Shown = { kind: "rahat" | "active" | "draft" | "retired"; layoutId: string | null; label: string };
/**
 * What the page is: a stage's report card, under its Classes; or one of the
 * school's other documents, under what it is, at its own address (the
 * page opened at any of its versions).
 */
export type EditorTarget =
  | { type: "stage"; stage: HpcStage; classes: string }
  | { type: "document"; kind: SchoolDocumentKind; kindLabel: string; href: string };
/** One version for the Versions list; `changed` is whether a version from Rahat's card carries the school's changes. */
export type CardVersion = { id: string; status: LayoutStatus; made: string; until: string | null; source: LayoutSource; changed: boolean };

type Props = {
  school: string;
  target: EditorTarget;
  name: string;
  shown: Shown;
  body: Json;
  hasActive: boolean;
  hasDraft: boolean;
  versions: CardVersion[];
  /** On a draft rebuilt from the school's own card, the places Rahat left for the admin. */
  unplaced: Unplaced[];
  /** The version shown was made from the school's own card, which the review shows beside it. */
  example: boolean;
  /** The current session's terms, for the card filled in for a child, and the one it starts at. */
  terms: CardTermChoice[];
  firstTerm: string | null;
  font: DocumentFont;
  letterhead: LetterheadView;
  /** A stage's report card: the grades it prints, the school's own or CBSE's (#512). */
  grades?: { bands: readonly GradeBand[]; own: boolean };
};

const SAVE_AFTER_MS = 1200;

// The drafts left with a save still to finish, by layout. Kept outside the page: on coming back, the page shown
// may be the one the browser kept from before the last words, so it reads the draft again once they are saved.
// While a draft is in here the page on it is older than the draft: it is held, and nothing from it is saved.
const leftDrafts = new Map<string, Promise<void>>();

// Through the draft's own address, so that a save sent while leaving arrives (lib/documents/leaving-send.ts).
function sendDraft(school: string, layoutId: string, body: unknown, keep: string[]) {
  return sendFromEditor<Awaited<ReturnType<typeof saveReportCardDraft>>>(`/api/documents/layouts/${layoutId}/draft`, { school, body, keep });
}
const LINK = "text-[15px] text-primary underline underline-offset-4 decoration-1 hover:text-primary-hover";

/** Asks once before a step that changes which card is in use, or replaces the draft; the step closes the question once done. */
function AskFirst({
  opener,
  question,
  yes,
  pendingLabel,
  pending,
  primary,
  onYes,
}: {
  opener: string;
  question: string;
  yes: string;
  pendingLabel: string;
  pending: boolean;
  primary: boolean;
  onYes: (close: () => void) => void;
}) {
  const words = documentsCopy().cards;
  const [asking, setAsking] = useState(false);
  if (!asking) {
    return primary ? (
      <PrimaryButton type="button" onClick={() => setAsking(true)}>
        {opener}
      </PrimaryButton>
    ) : (
      <TextButton type="button" onClick={() => setAsking(true)}>
        {opener}
      </TextButton>
    );
  }
  return (
    <div role="group" className="flex flex-col gap-3 rounded-md border border-edge bg-bg p-4">
      <p className="text-[15px] leading-[1.5] text-text">{question}</p>
      <div className="flex flex-wrap items-center gap-2">
        <SecondaryButton type="button" busy={pending} onClick={() => setAsking(false)}>
          {words.cancel}
        </SecondaryButton>
        <PrimaryButton type="button" busy={pending} onClick={() => onYes(() => setAsking(false))}>
          {pending ? pendingLabel : yes}
        </PrimaryButton>
      </div>
    </div>
  );
}

// The panel's parts are divided by a line when they stand one above the other beside the page.
function Panel({ title, className = "", children }: { title?: string; className?: string; children: ReactNode }) {
  return (
    <section className={`@min-[66rem]:border-t @min-[66rem]:border-divider @min-[66rem]:pt-5 @min-[66rem]:first:border-t-0 @min-[66rem]:first:pt-0 ${className}`}>
      {title ? <h2 className="font-heading font-semibold text-text text-[17px] leading-[1.3]">{title}</h2> : null}
      {children}
    </section>
  );
}

export default function CardEditor({
  school,
  target,
  name,
  shown,
  body,
  hasActive,
  hasDraft,
  versions,
  unplaced,
  example,
  terms,
  firstTerm,
  font,
  letterhead,
  grades,
}: Props) {
  const isStage = target.type === "stage";
  const words = isStage ? documentsCopy().cards : documentsCopy().schoolDocuments.editor;
  // Where the page lives: Versions link to it, and Make changes comes back to it.
  const home = isStage ? `/${school}/admin/documents/report-cards/${target.stage}` : target.href;
  const action = useSetupAction();
  const editing = shown.kind === "draft" && shown.layoutId !== null;
  const review = example && shown.layoutId !== null;
  // The whole screen, too, while Rahat's side panel is open: beside the panel, the side menu and School
  // set-up's list would leave the A4 page too narrow to read, just when the admin asks Rahat to change it (#674).
  const panelOpen = useRahatPanelOpen();
  useWidePage(review || panelOpen);
  const handle = useRef<EditorHandle | null>(null);

  // Saving as the admin types: one save at a time, the newest page last.
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "failed">("idle");
  const [saveError, setSaveError] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dirty = useRef(false);
  const running = useRef<Promise<boolean> | null>(null);
  // Whether anything was typed here, so that leaving has words the kept page may not have.
  const touched = useRef(false);

  // The places still to settle on a draft rebuilt from the school's own card.
  // Each save names them (saveReportCardDraft's keep), so a place settled
  // here leaves the draft with the next save; a new page from the server
  // brings its own list.
  const [places, setPlaces] = useState<Unplaced[]>(unplaced);
  const keep = useRef<string[]>(unplaced.map((u) => u.id));
  const placesKey = `${shown.layoutId}:${unplaced.map((u) => u.id).join(",")}`;
  const [seenKey, setSeenKey] = useState(placesKey);
  if (seenKey !== placesKey) {
    setSeenKey(placesKey);
    setPlaces(unplaced);
    keep.current = unplaced.map((u) => u.id);
  }
  // The places still to settle, marked on the page; a place settled with Done loses its mark at once.
  const marks = useMemo<PlaceMark[]>(() => (editing ? places.map((u) => ({ id: u.id, block: u.blockId, label: u.label })) : []), [editing, places]);

  async function saveNow(): Promise<boolean> {
    if (!editing || !handle.current) return true;
    if (running.current) await running.current;
    // A page older than the draft waits for the words left, and saves nothing unless it then reads the draft.
    const layoutId = shown.layoutId!;
    await leftDrafts.get(layoutId);
    if (leftDrafts.has(layoutId)) return false;
    if (!dirty.current) return true;
    dirty.current = false;
    setSaveState("saving");
    const attempt = (async () => {
      const done = await sendDraft(school, shown.layoutId!, handle.current!.getBody(), keep.current).catch(() => ({ ok: false as const, error: words.notSaved }));
      if (!done.ok) {
        dirty.current = true;
        setSaveState("failed");
        setSaveError(done.error);
        return false;
      }
      setSaveState("saved");
      setSaveError(null);
      return true;
    })();
    running.current = attempt;
    const ok = await attempt;
    running.current = null;
    return ok;
  }

  function changed() {
    dirty.current = true;
    touched.current = true;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void saveNow(), SAVE_AFTER_MS);
  }

  // Done on a place: it goes from the list at once and from the draft with a save straight away.
  function settle(id: string) {
    // Not on a page older than the draft: the place stays listed, to be settled once the page is read again.
    if (leftDrafts.has(shown.layoutId!)) return;
    keep.current = keep.current.filter((k) => k !== id);
    setPlaces((all) => all.filter((u) => u.id !== id));
    dirty.current = true;
    touched.current = true;
    if (timer.current) clearTimeout(timer.current);
    void saveNow();
  }

  // Leaving through a link, the side menu or the back button sends what is left. The words are read at once, the
  // editor being gone by the time a save already on its way finishes; if that one failed, they are sent again.
  const leave = useRef(() => {});
  leave.current = () => {
    if (timer.current) clearTimeout(timer.current);
    const layoutId = shown.layoutId;
    if (!editing || !layoutId || !handle.current || !touched.current) return;
    const last = handle.current.getBody();
    const places = keep.current;
    leftDrafts.set(
      layoutId,
      (async () => {
        // A save queued behind the one on its way starts as that one ends, so wait until none is running.
        while (running.current) await running.current;
        if (!dirty.current) return;
        dirty.current = false;
        await sendDraft(school, layoutId, last, places).catch(() => undefined);
      })(),
    );
  };
  useEffect(() => () => leave.current(), []);

  // A draft left a moment ago and opened again: held still until those words are saved, then read afresh.
  const [ready, setReady] = useState(false);
  const [unread, setUnread] = useState(false);
  // While Rahat answers, its own hold stays, whatever is read meanwhile.
  const answering = useRef(false);
  useEffect(() => {
    const layoutId = shown.layoutId;
    const left = layoutId ? leftDrafts.get(layoutId) : undefined;
    if (!ready || !editing || !layoutId || !left) return;
    let alive = true;
    handle.current?.hold(true);
    void left
      .then(() => readLayoutDraft(school, { layoutId }))
      .catch(() => null)
      .then((now) => {
        if (!alive || !handle.current) return;
        // Unread, the page stays held: saving what it shows could put older words back.
        if (!now?.ok) return setUnread(true);
        leftDrafts.delete(layoutId);
        if (!handle.current.takeBody(now.body as Body)) handle.current.setBody(now.body as Body);
        if (!answering.current) handle.current.hold(false);
      });
    return () => {
      alive = false;
    };
  }, [ready, editing, school, shown.layoutId]);

  // The page as laid out, or filled in for a child from a copy of it taken as the admin switches.
  const [view, setView] = useState<"layout" | "filled">("layout");
  const [copy, setCopy] = useState<{ body: Body; n: number }>({ body: body as Body, n: 0 });
  function showFilled() {
    setCopy((c) => ({ body: handle.current?.getBody() ?? (body as Body), n: c.n + 1 }));
    setView("filled");
  }

  // Another version shown (a draft put in use, a new draft opened): nothing of
  // the last one is waiting to be saved, its saving line goes, and the page
  // shows it as laid out.
  const shownId = shown.layoutId;
  useEffect(() => {
    if (timer.current) clearTimeout(timer.current);
    dirty.current = false;
    setSaveState("idle");
    setSaveError(null);
    setView("layout");
  }, [shownId]);

  // Rahat changing the draft from the bar (lib/documents/rahat-writes.ts,
  // lib/agent/changes/layouts-run.ts). Before Rahat answers, what was typed
  // is saved and the page holds its words still, so nothing typed then is
  // saved over Rahat's change, which a draft (keeping no versions) could not
  // tell. Once the answer ends, the page shows the draft as Rahat left it, as
  // one step Ctrl+Z takes back; if it cannot read it, it stays held and asks
  // for a reload rather than save over it. Showing another version, the bar's
  // refresh brings the draft Rahat made, unless ?version= pins the page to
  // that version, when it goes to the draft.
  const [rahatAnswering, setRahatAnswering] = useState(false);
  const [rahatUnseen, setRahatUnseen] = useState(false);
  const saveLatest = useRef(saveNow);
  saveLatest.current = saveNow;
  // Another version shown starts a new editor, which holds nothing.
  useEffect(() => {
    answering.current = false;
    setUnread(false);
    setRahatAnswering(false);
    setRahatUnseen(false);
  }, [shownId]);
  useEffect(() => {
    const writing = (e: Event) => {
      if (!editing || !handle.current) return;
      handle.current.hold(true);
      answering.current = true;
      setRahatAnswering(true);
      if (timer.current) clearTimeout(timer.current);
      (e as CustomEvent<WritingDetail>).detail?.waits.push(saveLatest.current());
    };
    const wrote = (e: Event) => {
      const changed = (e as CustomEvent<WroteDetail>).detail?.changed === true;
      if (!editing) {
        if (changed && new URLSearchParams(window.location.search).has("version")) window.location.assign(home);
        return;
      }
      void (async () => {
        if (changed && shown.layoutId) {
          const now = await readLayoutDraft(school, { layoutId: shown.layoutId }).catch(() => null);
          if (!now?.ok || !handle.current) {
            answering.current = false;
            setRahatAnswering(false);
            setRahatUnseen(true);
            return;
          }
          if (!handle.current.takeBody(now.body as Body)) handle.current.setBody(now.body as Body);
          // Read after Rahat's change, the page is the draft as it stands.
          leftDrafts.delete(shown.layoutId);
          setUnread(false);
        }
        answering.current = false;
        // A page still older than the draft stays held: an answer that changed nothing does not bring it up to date.
        if (!shown.layoutId || !leftDrafts.has(shown.layoutId)) handle.current?.hold(false);
        setRahatAnswering(false);
      })();
    };
    window.addEventListener(RAHAT_WRITING, writing);
    window.addEventListener(RAHAT_WROTE, wrote);
    return () => {
      window.removeEventListener(RAHAT_WRITING, writing);
      window.removeEventListener(RAHAT_WROTE, wrote);
    };
  }, [editing, home, school, shown.layoutId]);

  // Leaving with changes not yet saved asks the browser to hold the page.
  useEffect(() => {
    if (!editing) return;
    const hold = (e: BeforeUnloadEvent) => {
      if (dirty.current || running.current) e.preventDefault();
    };
    window.addEventListener("beforeunload", hold);
    return () => window.removeEventListener("beforeunload", hold);
  }, [editing]);

  function activate(close: () => void) {
    action.run(
      async () => {
        // The draft goes into use only with the words left a moment ago in it: saveNow waits for them.
        if (timer.current) clearTimeout(timer.current);
        if (!(await saveNow())) return { ok: false as const, error: leftDrafts.has(shown.layoutId!) ? words.lastWords : (saveError ?? words.notSaved) };
        return activateIt();
      },
      { doneMessage: words.activated, onDone: close },
    );
  }

  function activateIt() {
    return isStage ? activateReportCard(school, { layoutId: shown.layoutId! }) : activateSchoolDocument(school, { layoutId: shown.layoutId! });
  }

  // Starting again replaces the admin's changes, so none still waiting may be
  // saved over Rahat's card; the page then shows Rahat's card in the editor,
  // which takes a new body only through setBody.
  function startAgain(close: () => void) {
    if (target.type !== "stage") return;
    const stage = target.stage;
    action.run(
      async () => {
        // So that words left a moment ago cannot arrive after Rahat's card and replace it, nor be read back over it.
        await leftDrafts.get(shown.layoutId!);
        if (leftDrafts.has(shown.layoutId!)) return { ok: false as const, error: words.lastWords };
        if (timer.current) clearTimeout(timer.current);
        dirty.current = false;
        if (running.current) await running.current;
        dirty.current = false;
        const done = await putRahatsCardBack(school, { layoutId: shown.layoutId! });
        if (done.ok) {
          handle.current?.setBody(hpcLayoutBody(stage) as Body);
          setSaveState("idle");
          setSaveError(null);
        }
        return done;
      },
      { doneMessage: words.putBackDone, onDone: close },
    );
  }

  // Make changes opens the draft. A page opened at one version (?version=)
  // keeps showing that version on a refresh, so it goes to the stage's own
  // page, which shows the draft.
  function toTheDraft() {
    if (new URLSearchParams(window.location.search).has("version")) window.location.assign(home);
  }

  function makeChanges() {
    action.run(
      () => (target.type === "stage" ? startReportCardChanges(school, { stage: target.stage }) : startSchoolDocumentChanges(school, { layoutId: shown.layoutId! })),
      { onDone: toTheDraft },
    );
  }

  const saveLine = unread
    ? words.lastWords
    : rahatUnseen
    ? words.rahatChanged
    : rahatAnswering
      ? words.rahatAnswering
      : saveState === "saving"
        ? words.saving
        : saveState === "saved"
          ? words.saved
          : saveState === "failed"
            ? (saveError ?? words.notSaved)
            : null;
  const saveAlert = unread || rahatUnseen || (!rahatAnswering && saveState === "failed");

  // A place in For you to place is pressed: the page brings it into view, the cursor just after its words,
  // going back to the page as laid out first if the filled card is showing.
  function showPlace(id: string) {
    if (view === "layout") {
      handle.current?.showPlace(id);
      return;
    }
    setView("layout");
    requestAnimationFrame(() => handle.current?.showPlace(id));
  }

  const placeButton = (u: Unplaced) => (
    <button
      type="button"
      onClick={() => showPlace(u.id)}
      className="text-left text-[15px] font-medium text-text underline decoration-dashed decoration-primary underline-offset-4 hover:text-primary-hover"
    >
      {u.label}
    </button>
  );

  const actions = (
    <div className="flex flex-col items-start gap-3">
      {editing ? (
        <>
          <p className="text-[15px] leading-[1.5] text-muted">{words.editing}</p>
          {places.length > 0 ? (
            <p className="text-[15px] leading-[1.5] text-text">{words.unplaced.waiting}</p>
          ) : (
            <AskFirst
              opener={words.activate}
              question={hasActive ? `${words.activateAsk} ${words.activateKept}` : words.activateAsk}
              yes={words.activateYes}
              pendingLabel={words.activating}
              pending={action.pending}
              primary
              onYes={activate}
            />
          )}
          {isStage ? (
            <AskFirst
              opener={words.putBack}
              question={words.putBackAsk}
              yes={words.putBackYes}
              pendingLabel={words.starting}
              pending={action.pending}
              primary={false}
              onYes={startAgain}
            />
          ) : null}
        </>
      ) : shown.kind === "retired" ? (
        <PrimaryButton type="button" busy={action.pending} onClick={() => action.run(activateIt, { doneMessage: words.activated })}>
          {action.pending ? words.activating : words.versionUseAgain}
        </PrimaryButton>
      ) : (
        <>
          <PrimaryButton type="button" busy={action.pending} onClick={makeChanges}>
            {action.pending ? words.starting : words.makeChanges}
          </PrimaryButton>
          {target.type === "stage" && shown.kind === "rahat" && !hasActive ? (
            <SecondaryButton type="button" busy={action.pending} onClick={() => action.run(() => chooseRahatsReportCard(school, { stage: target.stage }), { doneMessage: words.activated })}>
              {words.useIt}
            </SecondaryButton>
          ) : null}
          {hasDraft ? <p className="text-[15px] text-muted">{words.shownDraft}</p> : null}
        </>
      )}
      {action.error ? (
        <p role="alert" className="text-[15px] text-primary-hover">
          {action.error}
        </p>
      ) : null}
      {action.done ? (
        <p role="status" className="text-[15px] text-text">
          {action.done}
        </p>
      ) : null}
    </div>
  );

  const placeItem = (u: Unplaced) => (
    <li key={u.id} className="rounded-md border border-edge p-3">
      {placeButton(u)}
      {u.note ? <p className="mt-1 text-[14px] leading-[1.45] text-muted">{u.note}</p> : null}
      <p className="mt-1 text-[14px] leading-[1.45] text-muted">
        {u.reason === "unsure" && u.maybe && fieldFor(u.maybe) ? words.unplaced.maybe(fieldFor(u.maybe)!.label) : words.unplaced.noRecord}
      </p>
      <TextButton type="button" className="mt-1" onClick={() => settle(u.id)}>
        {words.unplaced.done}
      </TextButton>
    </li>
  );

  const upload = (
    <SchoolCardUpload
      school={school}
      target={target.type === "stage" ? { type: "stage", stage: target.stage } : { type: "document", kind: target.kind, name }}
      hasDraft={hasDraft}
      onRead={toTheDraft}
    />
  );

  const versionList =
    versions.length === 0 ? (
      <p className="mt-2 text-[15px] leading-[1.5] text-muted">{words.versionsNone}</p>
    ) : (
      <ul className="mt-3 flex max-h-[22rem] flex-col gap-3 overflow-y-auto pr-1">
        {versions.map((v) => (
          <li key={v.id} className={`rounded-md border p-3 ${v.id === shown.layoutId ? "border-primary" : "border-edge"}`}>
            <p className="text-[15px] font-medium text-text">
              {v.status === "active" ? words.versionInUse : v.status === "draft" ? words.versionDraft : words.versionRetired(v.until ?? v.made)}
            </p>
            <p className="text-[14px] text-muted">
              {words.versionLine(v.made)} ·{" "}
              {v.source === "cbse_hpc"
                ? v.changed
                  ? words.versionRahatChanged
                  : words.versionFromRahat
                : v.source === "example"
                  ? words.versionFromExample
                  : words.versionByHand}
            </p>
            {v.id === shown.layoutId ? null : (
              <a href={`${home}?version=${v.id}`} className={`mt-1 inline-block ${LINK}`}>
                {words.versionLook}
              </a>
            )}
          </li>
        ))}
      </ul>
    );

  const switchButton = (to: "layout" | "filled", label: string, edge: string) => (
    <button
      type="button"
      aria-pressed={view === to}
      onClick={() => (to === "filled" ? showFilled() : setView("layout"))}
      className={`inline-flex min-h-[44px] items-center border px-3 text-[15px] transition-colors cursor-pointer focus-visible:relative focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2 ${edge} ${
        view === to ? "border-text bg-text text-bg" : "border-edge bg-bg text-text hover:border-muted"
      }`}
    >
      {label}
    </button>
  );

  // A school document that names no child is filled with the school's records, and its switch says so (#519).
  const namesNoChild = !isStage && !layoutNeeds(view === "filled" ? copy.body : body).child;

  const page = (
    <div className="min-w-0 flex-1">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <p className="text-[15px] font-medium text-text">{shown.label}</p>
        <div role="group" aria-label={words.fill.show} className="inline-flex">
          {switchButton("layout", editing ? words.fill.draft : words.fill.layout, "rounded-l-md")}
          {switchButton("filled", namesNoChild ? documentsCopy().schoolDocuments.editor.fill.headingSchool : words.fill.filled, "-ml-px rounded-r-md")}
        </div>
      </div>
      {/* Once opened, the filled card stays too, so the child and term chosen are still there after a look at the draft. */}
      {copy.n > 0 ? (
        <div hidden={view !== "filled"}>
          <CardFill
            // Another version starts with no child chosen.
            key={shown.layoutId ?? "rahat"}
            school={school}
            name={name}
            terms={terms}
            firstTerm={firstTerm}
            layout={copy}
            font={font}
            letterhead={letterhead}
            stage={target.type === "stage" ? target.stage : undefined}
            gradesKey={grades ? JSON.stringify(grades.bands) : undefined}
            document={isStage ? undefined : { needs: layoutNeeds(copy.body), words: documentsCopy().schoolDocuments.editor.fill }}
          />
        </div>
      ) : null}
      {/* The editor stays open while the filled card shows, so nothing typed is lost. */}
      <div hidden={view === "filled"}>
        <RahatEditor
          // A new editor for another version: it takes a body only as it opens.
          key={shown.layoutId ?? "rahat"}
          body={body as Body}
          editable={editing}
          font={font}
          letterhead={letterhead}
          label={words.pageLabel(name)}
          onChange={editing ? changed : undefined}
          places={marks}
          onReady={(h) => {
            handle.current = h;
            setReady(true);
          }}
          toolbarExtra={
            <>
              <RecordPicker words={words} onPick={(field) => handle.current?.insertField(field)} />
              {/* In the toolbar, which stays on screen, so the admin sees each save wherever they work on the card. */}
              {saveLine ? (
                <span role={saveAlert ? "alert" : "status"} className={`ml-auto px-2 text-[15px] ${saveAlert ? "text-primary-hover" : "text-muted"}`}>
                  {saveLine}
                </span>
              ) : null}
            </>
          }
        />
      </div>
    </div>
  );

  const heading = (
    <>
      <p className="text-[15px]">
        <a href={`/${school}/admin/documents`} className={LINK}>
          {words.back}
        </a>
      </p>
      <h1 className="mt-4 font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight">
        {words.heading}: {name}
      </h1>
      <p className="mt-2 text-muted text-[18px]">{target.type === "stage" ? target.classes : target.kindLabel}</p>
    </>
  );

  // The grades this stage's cards print, the school's own or CBSE's (#512). A card that has no Grade
  // place prints none, which the panel says, so a change here is never a puzzle.
  const gradesWords = documentsCopy().cards.grades;
  const gradeBands =
    target.type === "stage" && grades ? (
      <GradeBands
        school={school}
        stage={target.stage}
        bands={grades.bands}
        own={grades.own}
        printed={fieldsIn(body).includes("subjects.grade")}
      />
    ) : null;

  // A version made from the school's own card: the card and the page side by side on the whole
  // screen, with what can be done in a band above them (the owner's answer 1a).
  if (review) {
    return (
      <div>
        {heading}
        <div className="mt-8 flex flex-col gap-8">
          <div className="grid gap-6 border-b border-divider pb-8 @min-[60rem]:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
            {actions}
            {editing && places.length > 0 ? (
              <section>
                <h2 className="font-heading font-semibold text-text text-[17px] leading-[1.3]">{words.unplaced.heading}</h2>
                <p className="mt-2 text-[15px] leading-[1.5] text-muted">{words.unplaced.intro}</p>
                <ul className="mt-3 grid gap-3 grid-cols-[repeat(auto-fill,minmax(15rem,1fr))]">{places.map(placeItem)}</ul>
              </section>
            ) : null}
          </div>
          <div className="grid items-start gap-6 @min-[60rem]:grid-cols-2">
            <ExamplePane school={school} layoutId={shown.layoutId!} font={font} words={words.example.view} />
            {page}
          </div>
          <div className="grid gap-8 border-t border-divider pt-8 @min-[60rem]:grid-cols-2">
            {shown.kind === "retired" ? null : (
              <section>
                <h2 className="font-heading font-semibold text-text text-[17px] leading-[1.3]">{words.example.heading}</h2>
                {upload}
              </section>
            )}
            <section>
              <h2 className="font-heading font-semibold text-text text-[17px] leading-[1.3]">{words.versions}</h2>
              {versionList}
            </section>
            {gradeBands ? (
              <section>
                <h2 className="font-heading font-semibold text-text text-[17px] leading-[1.3]">{gradesWords.heading}</h2>
                {gradeBands}
              </section>
            ) : null}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div>
      {heading}

      <div className="@container mt-8">
        <div className="flex flex-col gap-8 @min-[66rem]:flex-row-reverse @min-[66rem]:items-start">
          <aside className="grid gap-6 border-b border-divider pb-8 @min-[36rem]:grid-cols-2 @min-[66rem]:sticky @min-[66rem]:top-6 @min-[66rem]:flex @min-[66rem]:w-[300px] @min-[66rem]:shrink-0 @min-[66rem]:flex-col @min-[66rem]:border-b-0 @min-[66rem]:pb-0">
            <Panel>{actions}</Panel>

            {editing && places.length > 0 ? (
              <Panel title={words.unplaced.heading}>
                <p className="mt-2 text-[15px] leading-[1.5] text-muted">{words.unplaced.intro}</p>
                <ul className="mt-3 flex flex-col gap-3">{places.map(placeItem)}</ul>
              </Panel>
            ) : null}

            {shown.kind === "retired" ? null : (
              // Above the page (two columns), the school's own card keeps the right-hand column to itself, so opening it
              // pushes nothing in the left-hand one down; beside the page the panel is one column again.
              <Panel title={words.example.heading} className="@min-[36rem]:col-start-2 @min-[36rem]:row-span-3 @min-[36rem]:row-start-1">
                {upload}
              </Panel>
            )}

            <Panel title={words.versions}>{versionList}</Panel>

            {gradeBands ? <Panel title={gradesWords.heading}>{gradeBands}</Panel> : null}
          </aside>

          {page}
        </div>
      </div>
    </div>
  );
}
