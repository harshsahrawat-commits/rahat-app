"use client";

/**
 * Upload from Excel, under "The week" on the Timetable page
 * (docs/timetable.md): the template to download, the file to choose, the
 * check that says which rows match, and one Save once every row does. The
 * file stays in the browser between the check and the save, and the save
 * reads it again on the server (app/actions/upload-timetable.ts), so what is
 * saved is what was checked, as the school stands at that moment; a file
 * changed on disk after it was chosen is chosen again.
 */

import { useId, useRef, useState } from "react";
import { checkTimetableUpload, saveTimetableUpload, timetableTemplate } from "@/app/actions/upload-timetable";
import type { Terms } from "@/lib/terms";
import { UPLOAD_MAX_BYTES } from "@/lib/timetable/upload";
import { PrimaryButton, SecondaryButton, TextButton } from "../ui/buttons";
import { FieldFrame, FormMessage } from "../ui/fields";
import { useSetupAction } from "../ui/useSetupAction";
import { timetableCopy } from "./copy";

const H3 = "font-heading font-semibold text-text text-[20px] leading-[1.25] tracking-tight";

type Checked = { ready: number; alreadySet: number; ending: number; left: number; held: number; problems: { row: number; words: string }[] };

export default function UploadWeek({ school, sessionId, terms }: { school: string; sessionId: string; terms: Terms }) {
  const w = timetableCopy(terms).upload;
  const id = useId();
  const fileRef = useRef<HTMLInputElement>(null);
  const checkButton = useRef<HTMLButtonElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [checked, setChecked] = useState<Checked | null>(null);
  /** Which action's message shows: only the latest one's, so an old save's words never sit beside a new check. */
  const [last, setLast] = useState<"check" | "save" | null>(null);
  const template = useSetupAction();
  const check = useSetupAction();
  const save = useSetupAction();

  /**
   * The chosen file as it is now, sent as a copy of its bytes. Chrome will not
   * read or send a chosen file that changed on disk after it was chosen (put
   * right in Excel and saved, say), so then this is null and the admin
   * chooses the file again.
   */
  async function form(): Promise<FormData | null> {
    const data = new FormData();
    if (!file) return data;
    try {
      data.set("file", new File([await file.arrayBuffer()], file.name, { type: file.type }));
      return data;
    } catch {
      return null;
    }
  }

  /** Lets the chosen file go, so the next one is chosen afresh. */
  function forget() {
    setChecked(null);
    setFile(null);
    if (fileRef.current) fileRef.current.value = "";
  }

  function download() {
    template.run(async () => {
      const result = await timetableTemplate(school, sessionId);
      if (result.ok) {
        const bytes = Uint8Array.from(atob(result.base64), (c) => c.charCodeAt(0));
        const url = URL.createObjectURL(
          new Blob([bytes], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }),
        );
        const link = document.createElement("a");
        link.href = url;
        link.download = result.name;
        document.body.appendChild(link);
        link.click();
        link.remove();
        // The browser has taken the file by now; the address is let go a little later for slow ones.
        window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
      }
      return result;
    });
  }

  function runCheck(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (check.pending || save.pending) return;
    setChecked(null);
    setLast("check");
    check.run(
      async () => {
        if (!file) return { ok: false as const, error: w.errors.noFile };
        // Refused here too: a server action's body stops at 3 MB, past which no words would come back.
        if (file.size > UPLOAD_MAX_BYTES) return { ok: false as const, error: w.errors.tooBig };
        const data = await form();
        if (!data) {
          forget();
          return { ok: false as const, error: w.errors.fileChanged };
        }
        return checkTimetableUpload(school, sessionId, data);
      },
      { onDone: (result) => setChecked({ ready: result.ready, alreadySet: result.alreadySet, ending: result.ending, left: result.left, held: result.held, problems: result.problems }) },
    );
  }

  function runSave() {
    if (check.pending || save.pending || !file) return;
    setLast("save");
    save.run(
      async () => {
        const data = await form();
        if (!data) {
          forget();
          return { ok: false as const, error: w.errors.fileChanged };
        }
        const result = await saveTimetableUpload(school, sessionId, data);
        // A refused save leaves only its refusal: the check's "ready to save"
        // and its Save button would say the opposite (#847). The file stays
        // chosen, to be checked again once the week or the file is put right,
        // and the focus goes to Check file, since Save is gone.
        if (!result.ok) {
          setChecked(null);
          checkButton.current?.focus();
        }
        return result;
      },
      { doneMessage: (result) => w.saved(result.saved, result.ended), onDone: forget },
    );
  }

  // A file that only takes lessons out is saved too: the week becomes the file (audit F-157).
  const canSave = checked !== null && checked.problems.length === 0 && (checked.ready > 0 || checked.ending > 0);

  return (
    <section aria-labelledby={`${id}-heading`} className="mt-12 max-w-[60rem]">
      <h3 id={`${id}-heading`} className={H3}>
        {w.heading}
      </h3>
      <p className="mt-2 text-[15px] leading-[1.55] text-muted">{w.intro}</p>
      <p className="mt-3 text-[15px] leading-[1.55] text-muted">
        <TextButton type="button" busy={template.pending} onClick={download}>
          {w.template}
        </TextButton>{" "}
        {w.templateHint}
      </p>
      <FormMessage error={template.error} />

      <form noValidate onSubmit={runCheck} className="mt-5 flex flex-col gap-4">
        <FieldFrame id={`${id}-file`} label={w.file}>
          <input
            ref={fileRef}
            id={`${id}-file`}
            type="file"
            accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
            disabled={check.pending || save.pending}
            onChange={(e) => {
              setFile(e.target.files?.[0] ?? null);
              setChecked(null);
              setLast(null);
            }}
            className="block w-full max-w-[28rem] text-[15px] text-text file:mr-3 file:rounded-md file:border file:border-edge file:bg-bg file:px-3 file:py-1.5 file:text-[15px] file:text-text"
          />
        </FieldFrame>
        <div className="flex flex-wrap items-center gap-3">
          <SecondaryButton ref={checkButton} type="submit" busy={check.pending || save.pending}>
            {check.pending ? w.checking : w.check}
          </SecondaryButton>
          {canSave ? (
            <PrimaryButton type="button" busy={save.pending} onClick={runSave}>
              {save.pending ? w.saving : w.save}
            </PrimaryButton>
          ) : null}
        </div>
        <FormMessage
          error={last === "check" ? check.error : last === "save" ? save.error : null}
          done={last === "save" ? save.done : null}
        />
      </form>

      {checked ? (
        <div className="mt-5 flex flex-col gap-2 text-[15px] leading-[1.55]" role="status">
          {checked.problems.length > 0 ? (
            <p className="text-text">{w.fixFirst(checked.problems.length)}</p>
          ) : checked.ready > 0 ? (
            <p className="text-text">{w.ready(checked.ready)}</p>
          ) : checked.ending === 0 ? (
            <p className="text-text">{checked.held > 0 ? w.nothingCanChange : w.nothingNew}</p>
          ) : null}
          {checked.problems.length === 0 && checked.ending > 0 ? <p className="text-text">{w.ending(checked.ending)}</p> : null}
          {checked.problems.length === 0 && checked.left > 0 ? <p className="text-muted">{w.left(checked.left)}</p> : null}
          {checked.problems.length === 0 && checked.held > 0 ? <p className="text-muted">{w.held(checked.held)}</p> : null}
          {checked.alreadySet > 0 ? <p className="text-muted">{w.alreadySet(checked.alreadySet)}</p> : null}
          {checked.problems.length > 0 ? (
            <ul aria-label={w.problemsLabel} className="mt-2 divide-y divide-border rounded-md border border-border bg-bg">
              {checked.problems.map((p, i) => (
                <li key={`${p.row}-${i}`} className="grid grid-cols-[6rem_minmax(0,1fr)] gap-3 px-4 py-2">
                  <span className="font-medium text-text">{w.rowLabel(p.row)}</span>
                  <span className="text-text">{p.words}</span>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
