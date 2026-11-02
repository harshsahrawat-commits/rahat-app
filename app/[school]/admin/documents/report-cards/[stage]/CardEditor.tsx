"use client";

/**
 * One stage's report card, for the admin (the documents' core, pull request
 * 7, part 2): the A4 page beside a panel of what can be done with it.
 *
 * - Rahat's card, or the card in use: Make changes opens a draft of it;
 *   Use this card puts Rahat's card in use as it is.
 * - A draft: the page can be changed and is saved as the admin types; Put a
 *   record here puts one of Rahat's records where the cursor is
 *   (lib/documents/fields.ts); Put these changes in use asks once, then
 *   makes it the card in use; Start again from Rahat's card asks once.
 * - An earlier version: Use this version again.
 *
 * Every version is kept and listed under Versions (decision 7). The actions
 * refresh School set-up's pages themselves, so the page redraws with the
 * change (useSetupAction).
 */

import { useEffect, useRef, useState, type ReactNode } from "react";
import RahatEditor, { type EditorHandle } from "@/components/documents/editor/RahatEditor";
import {
  activateReportCard,
  chooseRahatsReportCard,
  putRahatsCardBack,
  saveReportCardDraft,
  startReportCardChanges,
} from "@/app/actions/setup-layouts";
import { FIELD_GROUPS, FIELDS } from "@/lib/documents/fields";
import type { DocumentFont } from "@/lib/documents/fonts";
import { hpcLayoutBody, type HpcStage } from "@/lib/documents/hpc";
import type { LayoutSource, LayoutStatus } from "@/lib/documents/layouts";
import type { LetterheadView } from "@/lib/documents/look";
import type { Json } from "@/lib/supabase/database.types";
import { PrimaryButton, SecondaryButton, TextButton } from "../../../ui/buttons";
import { useSetupAction } from "../../../ui/useSetupAction";
import { documentsCopy } from "../../copy";

type Body = Parameters<EditorHandle["setBody"]>[0];

export type Shown = { kind: "rahat" | "active" | "draft" | "retired"; layoutId: string | null; label: string };
export type CardVersion = { id: string; status: LayoutStatus; made: string; until: string | null; source: LayoutSource };

type Props = {
  school: string;
  stage: HpcStage;
  name: string;
  classes: string;
  shown: Shown;
  body: Json;
  hasActive: boolean;
  hasDraft: boolean;
  versions: CardVersion[];
  font: DocumentFont;
  letterhead: LetterheadView;
};

const SAVE_AFTER_MS = 1200;
const LINK = "text-[15px] text-primary underline underline-offset-4 decoration-1 hover:text-primary-hover";

/** Asks once before a step that changes which card is in use, or replaces the draft. */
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
  onYes: () => void;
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
        <PrimaryButton type="button" busy={pending} onClick={onYes}>
          {pending ? pendingLabel : yes}
        </PrimaryButton>
      </div>
    </div>
  );
}

function Panel({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <section className="border-t border-divider pt-5 first:border-t-0 first:pt-0">
      {title ? <h2 className="font-heading font-semibold text-text text-[17px] leading-[1.3]">{title}</h2> : null}
      {children}
    </section>
  );
}

export default function CardEditor({ school, stage, name, classes, shown, body, hasActive, hasDraft, versions, font, letterhead }: Props) {
  const words = documentsCopy().cards;
  const action = useSetupAction();
  const editing = shown.kind === "draft" && shown.layoutId !== null;
  const handle = useRef<EditorHandle | null>(null);

  // Saving as the admin types: one save at a time, the newest page last.
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "failed">("idle");
  const [saveError, setSaveError] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dirty = useRef(false);
  const running = useRef<Promise<boolean> | null>(null);

  async function saveNow(): Promise<boolean> {
    if (!editing || !handle.current) return true;
    if (running.current) await running.current;
    if (!dirty.current) return true;
    dirty.current = false;
    setSaveState("saving");
    const attempt = (async () => {
      const done = await saveReportCardDraft(school, { layoutId: shown.layoutId!, body: handle.current!.getBody() });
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
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void saveNow(), SAVE_AFTER_MS);
  }

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  // Leaving with changes not yet saved asks the browser to hold the page.
  useEffect(() => {
    if (!editing) return;
    const hold = (e: BeforeUnloadEvent) => {
      if (dirty.current || running.current) e.preventDefault();
    };
    window.addEventListener("beforeunload", hold);
    return () => window.removeEventListener("beforeunload", hold);
  }, [editing]);

  function activate() {
    action.run(
      async () => {
        if (timer.current) clearTimeout(timer.current);
        if (!(await saveNow())) return { ok: false as const, error: saveError ?? words.notSaved };
        return activateReportCard(school, { layoutId: shown.layoutId! });
      },
      { doneMessage: words.activated },
    );
  }

  // Starting again replaces the admin's changes, so none still waiting may be
  // saved over Rahat's card; the page then shows Rahat's card in the editor,
  // which takes a new body only through setBody.
  function startAgain() {
    action.run(async () => {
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
    });
  }

  // Make changes opens the draft. A page opened at one version (?version=)
  // keeps showing that version on a refresh, so it goes to the stage's own
  // page, which shows the draft.
  function makeChanges() {
    action.run(() => startReportCardChanges(school, { stage }), {
      onDone: () => {
        if (new URLSearchParams(window.location.search).has("version")) window.location.assign(`/${school}/admin/documents/report-cards/${stage}`);
      },
    });
  }

  const groups = FIELD_GROUPS.map((g) => ({ group: g, fields: FIELDS.filter((f) => f.group === g) }));
  const saveLine = saveState === "saving" ? words.saving : saveState === "saved" ? words.saved : saveState === "failed" ? (saveError ?? words.notSaved) : null;

  return (
    <div>
      <p className="text-[15px]">
        <a href={`/${school}/admin/documents`} className={LINK}>
          {words.back}
        </a>
      </p>
      <h1 className="mt-4 font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight">
        {words.heading}: {name}
      </h1>
      <p className="mt-2 text-muted text-[18px]">{classes}</p>

      <div className="mt-8 flex items-start gap-8">
        <div className="min-w-0 flex-1">
          <p className="mb-3 text-[15px] font-medium text-text">{shown.label}</p>
          <RahatEditor
            body={body as Body}
            editable={editing}
            font={font}
            letterhead={letterhead}
            label={words.pageLabel(name)}
            onChange={editing ? changed : undefined}
            onReady={(h) => {
              handle.current = h;
            }}
          />
        </div>

        <aside className="sticky top-6 flex w-[340px] shrink-0 flex-col gap-6">
          <Panel>
            <div className="flex flex-col items-start gap-3">
              {editing ? (
                <>
                  <p className="text-[15px] leading-[1.5] text-muted">{words.editing}</p>
                  {saveLine ? (
                    <p role={saveState === "failed" ? "alert" : "status"} className={`text-[15px] ${saveState === "failed" ? "text-primary-hover" : "text-muted"}`}>
                      {saveLine}
                    </p>
                  ) : null}
                  <AskFirst
                    opener={words.activate}
                    question={words.activateAsk}
                    yes={words.activateYes}
                    pendingLabel={words.activating}
                    pending={action.pending}
                    primary
                    onYes={activate}
                  />
                  <AskFirst
                    opener={words.putBack}
                    question={words.putBackAsk}
                    yes={words.putBackYes}
                    pendingLabel={words.starting}
                    pending={action.pending}
                    primary={false}
                    onYes={startAgain}
                  />
                </>
              ) : shown.kind === "retired" ? (
                <PrimaryButton type="button" busy={action.pending} onClick={() => action.run(() => activateReportCard(school, { layoutId: shown.layoutId! }), { doneMessage: words.activated })}>
                  {action.pending ? words.activating : words.versionUseAgain}
                </PrimaryButton>
              ) : (
                <>
                  <PrimaryButton type="button" busy={action.pending} onClick={makeChanges}>
                    {action.pending ? words.starting : words.makeChanges}
                  </PrimaryButton>
                  {shown.kind === "rahat" && !hasActive ? (
                    <SecondaryButton type="button" busy={action.pending} onClick={() => action.run(() => chooseRahatsReportCard(school, { stage }), { doneMessage: words.activated })}>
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
          </Panel>

          {editing ? (
            <Panel title={words.records}>
              <p className="mt-2 text-[15px] leading-[1.5] text-muted">{words.recordsHint}</p>
              <p className="mt-2 text-[15px] leading-[1.5] text-muted">{words.recordsRepeat}</p>
              <div className="mt-4 flex max-h-[420px] flex-col gap-4 overflow-y-auto pr-1">
                {groups.map(({ group, fields }) => (
                  <div key={group}>
                    <h3 className="text-[14px] font-semibold text-text">{words.groups[group]}</h3>
                    <ul className="mt-2 flex flex-wrap gap-2">
                      {fields.map((f) => (
                        <li key={f.key}>
                          <button
                            type="button"
                            onClick={() => handle.current?.insertField({ key: f.key, label: f.label })}
                            className="rahat-field-pick inline-flex min-h-[36px] items-center rounded-full border border-edge bg-surface px-3 text-[14px] text-text hover:border-muted cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-primary"
                          >
                            {f.label}
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </Panel>
          ) : null}

          <Panel title={words.versions}>
            {versions.length === 0 ? (
              <p className="mt-2 text-[15px] leading-[1.5] text-muted">{words.versionsNone}</p>
            ) : (
              <ul className="mt-3 flex flex-col gap-3">
                {versions.map((v) => (
                  <li key={v.id} className={`rounded-md border p-3 ${v.id === shown.layoutId ? "border-primary" : "border-edge"}`}>
                    <p className="text-[15px] font-medium text-text">
                      {v.status === "active" ? words.versionInUse : v.status === "draft" ? words.versionDraft : words.versionRetired(v.until ?? v.made)}
                    </p>
                    <p className="text-[14px] text-muted">
                      {words.versionLine(v.made)} ·{" "}
                      {v.source === "cbse_hpc" ? words.versionFromRahat : v.source === "example" ? words.versionFromExample : words.versionByHand}
                    </p>
                    {v.id === shown.layoutId ? null : (
                      <a href={`/${school}/admin/documents/report-cards/${stage}?version=${v.id}`} className={`mt-1 inline-block ${LINK}`}>
                        {words.versionLook}
                      </a>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </aside>
      </div>
    </div>
  );
}
