"use client";

/**
 * The Upload page's working part (docs/transport.md, "A school's sheet"): the
 * template to download, the file to choose, the check that says what is new
 * and what could not be placed, and Save. The file stays in the browser
 * between the check and the save, and the save reads it again on the server
 * (app/actions/upload-buses.ts), as the school stands at that moment; a file
 * changed on disk after it was chosen is chosen again. What is left out stays
 * on the page after the save, to be put right on the sheet.
 */

import { useRef, useState } from "react";
import { busTemplate, checkBusUpload, saveBusUpload, type BusUploadAnswer } from "@/app/actions/upload-buses";
import { useSetupAction } from "@/app/[school]/admin/ui/useSetupAction";
import { PROSE } from "@/lib/page-frame";
import { UPLOAD_MAX_BYTES } from "@/lib/transport/upload";
import { countsInWords, UPLOAD_WORDS as words } from "@/lib/transport/upload-words";
import { BUTTON, HINT, LABEL, PRIMARY } from "../parts";

type Answer = Extract<BusUploadAnswer, { ok: true }>;

export default function UploadBuses({ school }: { school: string }) {
  const box = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  /** The latest check's answer, or the save's once it is saved. */
  const [got, setGot] = useState<{ saved: boolean; answer: Answer } | null>(null);
  const template = useSetupAction();
  const upload = useSetupAction();
  const [busy, setBusy] = useState<"check" | "save">("check");

  /** Lets the chosen file go, so the next one is chosen afresh. */
  function forget() {
    setFile(null);
    if (box.current) box.current.value = "";
  }

  function download() {
    if (template.pending) return;
    template.run(async () => {
      const result = await busTemplate(school);
      if (result.ok) {
        const bytes = Uint8Array.from(atob(result.base64), (c) => c.charCodeAt(0));
        const url = URL.createObjectURL(new Blob([bytes], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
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

  function run(what: "check" | "save") {
    if (upload.pending) return;
    setBusy(what);
    if (what === "check") setGot(null);
    upload.run(
      async (): Promise<BusUploadAnswer> => {
        if (!file) return { ok: false, error: words.errors.noFile };
        // Refused here too: a server action's body stops at 3 MB, past which no words would come back.
        if (file.size > UPLOAD_MAX_BYTES) return { ok: false, error: words.errors.tooBig };
        const form = new FormData();
        try {
          // A copy of its bytes: Chrome will not send a chosen file that changed on disk since.
          form.set("file", new File([await file.arrayBuffer()], file.name, { type: file.type }));
        } catch {
          forget();
          setGot(null);
          return { ok: false, error: words.errors.fileChanged };
        }
        const answer = what === "check" ? await checkBusUpload(school, form) : await saveBusUpload(school, form);
        // A save that stopped leaves only its words: the check's "Ready to save" would say the opposite. The file stays chosen, to go on from there.
        if (!answer.ok) setGot(null);
        return answer;
      },
      {
        onDone: (answer) => {
          setGot({ saved: what === "save", answer });
          if (what === "save") forget();
        },
      },
    );
  }

  const counts = got ? countsInWords(got.answer.counts) : "";

  return (
    <>
      <div className="mt-6">
        <button type="button" onClick={download} aria-disabled={template.pending || undefined} aria-describedby="template-hint" className={BUTTON}>
          {words.template}
        </button>
        <p id="template-hint" className={`mt-2 ${HINT} ${PROSE}`}>
          {words.templateHint}
        </p>
        {template.error ? (
          <p role="alert" className="mt-2 text-[16px] text-error">
            {template.error}
          </p>
        ) : null}
      </div>

      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          run("check");
        }}
        className="mt-8 flex flex-col items-start gap-4"
      >
        <label className="flex min-w-0 flex-col gap-2">
          <span className={LABEL}>{words.file}</span>
          <input
            ref={box}
            type="file"
            accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            disabled={upload.pending}
            onChange={(e) => {
              setFile(e.target.files?.[0] ?? null);
              setGot(null);
              upload.setError(null);
            }}
            className="block w-full max-w-[28rem] text-[16px] text-text file:mr-3 file:min-h-[44px] file:rounded-md file:border file:border-edge file:bg-bg file:px-4 file:text-[15px] file:text-text"
          />
        </label>
        <button type="submit" aria-disabled={upload.pending || undefined} className={BUTTON}>
          {upload.pending && busy === "check" ? words.checking : words.check}
        </button>
        {upload.error ? (
          <p role="alert" className={`text-[16px] text-error ${PROSE}`}>
            {upload.error}
          </p>
        ) : null}
      </form>

      {got ? (
        <section aria-labelledby="found" className="mt-10">
          <div role="status">
            <h2 id="found" className="font-heading text-[26px] font-semibold text-text">
              {got.saved ? words.saved : counts ? words.found : words.nothingNew}
            </h2>
            {counts ? <p className="mt-2 text-[18px] text-text">{counts}.</p> : null}
            {got.answer.already > 0 ? <p className="mt-1 text-[16px] text-muted">{words.already(got.answer.already)}</p> : null}
            {got.answer.noBus > 0 ? <p className="mt-1 text-[16px] text-muted">{words.noBus(got.answer.noBus)}</p> : null}
          </div>
          {counts && !got.saved ? (
            <div className="mt-4">
              {got.answer.counts.children > 0 ? (
                <p id="families-next" className={`mb-3 ${HINT} ${PROSE}`}>
                  {words.familiesNext}
                </p>
              ) : null}
              <button type="button" onClick={() => run("save")} aria-disabled={upload.pending || undefined} className={PRIMARY}>
                {upload.pending && busy === "save" ? words.saving : words.save}
              </button>
            </div>
          ) : null}
          {got.answer.left.length > 0 ? (
            <section aria-labelledby="left-out" className="mt-8">
              <h3 id="left-out" className="text-[20px] font-semibold text-text">
                {words.leftTitle}
              </h3>
              <p className={`mt-1 text-[16px] text-muted ${PROSE}`}>{got.saved ? words.leftAfter : counts ? words.leftBefore : words.leftOnly}</p>
              <ul className="mt-3 divide-y divide-border rounded-xl border border-border bg-surface">
                {got.answer.left.map((l, i) => (
                  <li key={i} className="grid gap-x-4 px-5 py-3 text-[16px] sm:grid-cols-[11rem_minmax(0,1fr)]">
                    <span className="font-medium text-text">{l.where}</span>
                    <span className="break-words text-text">{l.words}</span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </section>
      ) : null}
    </>
  );
}
