"use client";

/**
 * A leaver's "Working files" (F-068; L17c of docs/leaving-plan.md, Part 11):
 * where Rahat sends each of her working files the day after her last day,
 * with its one-line reason and any passage going to another part's holder,
 * files Rahat is not sure of first. On her page in School set-up the admin
 * can change a file's part ("Change") or keep a passage from going ("Drop",
 * then "Undo") up to the end of her last day; if the admin does nothing,
 * Rahat's sort stands. On her handover page she reads the same list and
 * changes nothing (Harsh, 12 December 2026: no sorting by the leaver), on
 * her home page in "Before your last day", under her handover notes
 * (nested). Once her files have passed it says who has each now.
 *
 * Whether Change and Drop show is the database's answer (can_change of
 * file_sort_for()), and so is every refusal (change_file_part(),
 * drop_file_piece()); lib/leaving/working-files.ts words them. Each save
 * runs through useSetupAction, as every School set-up save does: the action
 * revalidates the page, and the hook wakes a redraw that Next.js 15.5 can
 * miss on a long page (#252), which left a dropped passage showing Drop.
 */

import { useState } from "react";
import { changeFilePart, dropFilePiece } from "@/app/actions/working-files";
import { startingChoice, valuePart, WORKING_FILES_WORDS as w, type FilePiece, type PartChoice, type WorkingFile, type WorkingFilesView } from "@/lib/leaving/working-files";
import { PrimaryButton, TextButton } from "../../ui/buttons";
import { FormMessage, SelectField, WIDTH } from "../../ui/fields";
import { useSetupAction } from "../../ui/useSetupAction";

const H2 = "font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight";
const H3 = "font-heading font-semibold text-text text-[22px]";

export default function WorkingFiles({
  school,
  staffId,
  view,
  intro,
  headingId = "person-working-files",
  nested = false,
}: {
  school: string;
  staffId: string;
  view: WorkingFilesView;
  /** The words under the heading: the admin's, after passing, or hers. */
  intro: string;
  headingId?: string;
  /** Inside another section (her "Before your last day"): a smaller heading and no rule above it. */
  nested?: boolean;
}) {
  const Heading = nested ? "h3" : "h2";
  return (
    <section aria-labelledby={headingId} className={nested ? "min-w-0" : "min-w-0 border-t border-border pt-8"}>
      <Heading id={headingId} className={nested ? H3 : H2}>
        {w.heading}
      </Heading>
      <p className="mt-2 max-w-[60rem] text-[15px] text-muted">{intro}</p>
      {view.files.length === 0 ? (
        <p className="mt-3 text-[15px] text-muted">{w.none}</p>
      ) : (
        // Nested in her home page's left column, one card a row: the two-column switch measures the whole page.
        <ul className={nested ? "mt-4 grid grid-cols-1 gap-4" : "mt-4 grid grid-cols-1 gap-4 @min-[72rem]:grid-cols-2"}>
          {view.files.map((f) => (
            <FileCard key={f.id} school={school} staffId={staffId} file={f} parts={view.parts} />
          ))}
        </ul>
      )}
    </section>
  );
}

function FileCard({ school, staffId, file, parts }: { school: string; staffId: string; file: WorkingFile; parts: PartChoice[] }) {
  const [changing, setChanging] = useState(false);
  const [chosen, setChosen] = useState(startingChoice(file.part, parts));
  const [shown, setShown] = useState(true);
  const { pending: busy, error, done, run, setError } = useSetupAction();
  const selectId = `working-file-${file.id}`;

  function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const part = valuePart(chosen);
    setShown(true);
    run(() => changeFilePart(school, { staffId, documentId: file.id, part: part?.part ?? null, ref: part?.ref ?? null }), {
      doneMessage: w.changed(file.title),
      onDone: () => setChanging(false),
    });
  }

  return (
    <li className="min-w-0 rounded-md border border-border bg-surface px-5 py-4">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <p className="min-w-0 break-words text-[17px] font-medium text-text">{file.title}</p>
        {file.state === "unsure" ? (
          <span className="inline-flex items-center rounded-[6px] border border-primary px-2 text-[14px] font-semibold leading-[1.5] text-primary">
            {w.notSureTag}
          </span>
        ) : null}
      </div>
      <p className="mt-1 text-[15px] text-text">{file.where}</p>
      {file.why ? <p className="mt-1 text-[15px] text-muted">{file.why}</p> : null}

      {file.pieces.length > 0 ? (
        <ul className="mt-3 flex flex-col gap-3">
          {file.pieces.map((p) => (
            <Passage key={p.id} school={school} staffId={staffId} title={file.title} piece={p} canDrop={file.canDrop} />
          ))}
        </ul>
      ) : null}

      {file.canChange ? (
        changing ? (
          <form noValidate onSubmit={save} className="mt-3 flex flex-col gap-3">
            <SelectField
              id={selectId}
              label={w.partLabel}
              hint={w.noPartHint}
              value={chosen}
              onChange={(e) => {
                if (!busy) setChosen(e.target.value);
              }}
              aria-readonly={busy || undefined}
              width={WIDTH.wide}
            >
              <option value="">{w.noPart}</option>
              {parts.map((p) => (
                <option key={p.value} value={p.value}>
                  {p.label}
                </option>
              ))}
            </SelectField>
            <div className="flex flex-wrap items-center gap-3">
              <PrimaryButton type="submit" busy={busy}>
                {w.save}
              </PrimaryButton>
              <TextButton
                type="button"
                onClick={() => {
                  if (busy) return;
                  setChanging(false);
                  setChosen(startingChoice(file.part, parts));
                  setError(null);
                }}
              >
                {w.cancel}
              </TextButton>
            </div>
          </form>
        ) : (
          <TextButton
            type="button"
            className="mt-2"
            aria-label={`${w.change}: ${file.title}`}
            onClick={() => {
              setChanging(true);
              setShown(false);
            }}
          >
            {w.change}
          </TextButton>
        )
      ) : null}
      <FormMessage done={shown ? done : null} error={error} />
    </li>
  );
}

function Passage({ school, staffId, title, piece, canDrop }: { school: string; staffId: string; title: string; piece: FilePiece; canDrop: boolean }) {
  const { pending: busy, error, done, run } = useSetupAction();

  function drop(drop: boolean) {
    if (busy) return;
    run(() => dropFilePiece(school, { staffId, pieceId: piece.id, drop }), { doneMessage: drop ? w.droppedDone : w.undone });
  }

  return (
    <li className="min-w-0 border-l-2 border-edge pl-4">
      <p className="text-[15px] font-medium text-text">{w.passageTo(piece.to)}</p>
      <blockquote className={`mt-1 whitespace-pre-line break-words text-[15px] ${piece.dropped ? "text-muted line-through" : "text-text"}`}>
        {piece.passage}
      </blockquote>
      {piece.why ? <p className="mt-1 text-[15px] text-muted">{piece.why}</p> : null}
      {piece.dropped ? <p className="mt-1 text-[15px] text-text">{w.dropped}</p> : null}
      {canDrop ? (
        // delete-confirm-allow: only marks the passage as not handed on; Undo takes its place.
        <TextButton
          type="button"
          busy={busy}
          aria-label={`${piece.dropped ? w.undo : w.drop}: ${w.passageTo(piece.to)}, ${title}`}
          onClick={() => drop(!piece.dropped)}
        >
          {piece.dropped ? w.undo : w.drop}
        </TextButton>
      ) : null}
      <FormMessage done={done} error={error} />
    </li>
  );
}
