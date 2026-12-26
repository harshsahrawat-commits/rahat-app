"use client";

/**
 * "Add files", on a school's case file (docs/adapting-plan.md,
 * sections 5.1 and 5.2): what the school handed over, up to ten files at a
 * time, each up to 25 MB, of the kinds Rahat takes. Each file goes from the
 * browser straight to the private bucket with a one-time link, so a 25 MB
 * handbook never passes through Rahat's server, and is then kept in the case
 * as a document or a photo of its own (app/actions/case-file.ts). A file
 * that fails is named with the reason; the others are kept. Two or more
 * photos of one paper can be kept as the pages of one document instead (A5),
 * in the order of their names, all or none. Nothing is read here: each
 * document is read on its own page.
 */

import { useRef, useState } from "react";
import { caseUploadLinks, recordCaseUploads } from "@/app/actions/case-file";
import { PrimaryButton } from "@/app/[school]/admin/ui/buttons";
import CheckChip from "@/app/[school]/admin/ui/CheckChip";
import { FieldFrame, SelectField, TextField, WIDTH } from "@/app/[school]/admin/ui/fields";
import { useRefreshPage } from "@/components/app/use-refresh-page";
import { FINDINGS_PICTURE_TYPES } from "@/lib/adapting/case-findings";
import { UPLOAD_ACCEPT, WORKSPACE_BUCKET, fileAs, uploadProblem, uploadTypeOf, type UploadType } from "@/lib/documents/rules";
import { createClient } from "@/lib/supabase/client";
import { CASE_COPY } from "./case-view";
import { useCaseDay } from "./useCaseDay";

const words = CASE_COPY.upload;

type State = { busy: boolean; progress: string | null; done: string | null; problems: string[] };
const IDLE: State = { busy: false, progress: null, done: null, problems: [] };
// The box's value while the person chosen is no longer on the list: "" already means nobody in particular.
const GONE = "gone";

const isPagePicture = (type: string | null) => type !== null && (FINDINGS_PICTURE_TYPES as readonly string[]).includes(type);

/** Pages in the order of their names, as a phone names photos in the order they were taken: IMG_9 before IMG_10. */
const byName = (a: { file: File }, b: { file: File }) => a.file.name.localeCompare(b.file.name, "en", { numeric: true, sensitivity: "base" });

export default function UploadFiles({ slug, people, today: serverToday, drawnAt }: { slug: string; people: readonly { id: string; name: string }[]; today: string; drawnAt: number }) {
  const picker = useRef<HTMLInputElement>(null);
  const [from, setFrom] = useState("");
  const { day, today, earliest, setDay, dayToSend } = useCaseDay(serverToday, drawnAt);
  const [state, setState] = useState<State>(IDLE);
  // Whether the files chosen are two or more photos, which may be kept as one document, and whether the member said they are.
  const [canJoin, setCanJoin] = useState(false);
  const [together, setTogether] = useState(false);
  const refresh = useRefreshPage();
  // Someone chosen a moment ago and since taken off the list is no longer
  // offered. The box asks for a fresh choice rather than falling back to
  // "Nobody in particular", because who gave a file never changes once kept;
  // an upload sent anyway is refused before its links are made.
  const gone = from !== "" && !people.some((p) => p.id === from);

  async function upload() {
    if (state.busy) return;
    const picked = Array.from(picker.current?.files ?? []).map((file) => ({ file, type: uploadTypeOf(file) }));
    const problem = uploadProblem(picked.map((f) => ({ type: f.type ?? "", size: f.file.size })));
    if (problem) {
      setState({ ...IDLE, problems: [words.errors[problem]] });
      return;
    }
    const join = together && picked.length > 1 && picked.every((f) => isPagePicture(f.type));
    const files = join ? [...picked].sort(byName) : picked;
    const typed = files as { file: File; type: UploadType }[];
    setState({ ...IDLE, busy: true, progress: words.sending(0, typed.length) });

    // Who gave them and the day are checked with the links, before a file travels.
    const on = dayToSend();
    let start: Awaited<ReturnType<typeof caseUploadLinks>>;
    try {
      start = await caseUploadLinks(slug, { files: typed.map((f) => ({ type: f.type, size: f.file.size })), from, day: on });
    } catch {
      // The connection dropped, or the server did not answer: nothing was sent.
      setState({ ...IDLE, problems: [words.errors.start] });
      return;
    }
    if (!start.ok) {
      setState({ ...IDLE, problems: [start.error] });
      return;
    }
    const storage = createClient().storage.from(WORKSPACE_BUCKET);
    const arrived: { fileId: string; type: UploadType; name: string }[] = [];
    const all: { fileId: string; type: UploadType; name: string }[] = [];
    const notSent = new Set<string>();
    const problems: string[] = [];
    for (const [i, link] of start.value.entries()) {
      const { file: chosen, type } = typed[i]!;
      const file = fileAs(chosen, type);
      all.push({ fileId: link.fileId, type, name: file.name });
      try {
        const { error } = await storage.uploadToSignedUrl(link.path, link.token, file, { contentType: type });
        if (error) throw error;
        arrived.push({ fileId: link.fileId, type, name: file.name });
      } catch {
        notSent.add(link.fileId);
        problems.push(words.notAdded(file.name, words.errors.send));
      }
      setState((s) => ({ ...s, progress: words.sending(i + 1, typed.length) }));
    }
    if (arrived.length === 0) {
      setState({ ...IDLE, problems });
      return;
    }

    setState((s) => ({ ...s, progress: words.keeping }));
    let recorded: Awaited<ReturnType<typeof recordCaseUploads>>;
    try {
      // The pages of one document are sent whole, also one that did not arrive: the server keeps them all or none, and takes back what arrived.
      recorded = await recordCaseUploads(slug, join ? { files: all, from, day: on, together: true } : { files: arrived, from, day: on });
    } catch {
      // No answer came back, so some may be kept and some not: the list below shows which once the page is drawn again.
      setState({ ...IDLE, problems: [...problems, words.errors.noAnswer] });
      refresh();
      return;
    }
    if (!recorded.ok) {
      setState({ ...IDLE, problems: [...problems, recorded.error] });
      return;
    }
    const names = new Map(all.map((a) => [a.fileId, a.name]));
    // A page that did not arrive is already named above, with why.
    for (const f of recorded.value.failed.filter((x) => !notSent.has(x.fileId))) problems.push(words.notAdded(names.get(f.fileId) ?? "", f.error));
    const added = recorded.value.added.length;
    setState({ ...IDLE, done: added > 0 ? (join ? words.addedTogether(added) : words.added(added)) : null, problems });
    if (added > 0) {
      if (picker.current) picker.current.value = "";
      setCanJoin(false);
      setTogether(false);
      refresh();
    }
  }

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void upload();
      }}
      className="flex flex-col gap-4"
    >
      <FieldFrame id="upload-files" label={words.files} hint={words.filesHint}>
        <input
          ref={picker}
          id="upload-files"
          type="file"
          multiple
          accept={`${UPLOAD_ACCEPT},.jpeg`}
          aria-describedby="upload-files-hint"
          // Files chosen while a batch is on its way would start a second one
          // over its messages, so the picker waits for the first to finish.
          disabled={state.busy}
          onChange={(e) => {
            if (state.busy) return;
            setState(IDLE);
            const chosenFiles = Array.from(e.target.files ?? []);
            const joinable = chosenFiles.length > 1 && chosenFiles.every((file) => isPagePicture(uploadTypeOf(file)));
            setCanJoin(joinable);
            if (!joinable) setTogether(false);
          }}
          className="w-full rounded-md border border-edge bg-bg px-3 py-2 text-[15px] text-text file:mr-4 file:cursor-pointer file:rounded-md file:border file:border-edge file:bg-bg file:px-3 file:py-1.5 file:text-[15px] file:font-medium file:text-text focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        />
      </FieldFrame>
      {canJoin ? (
        <div className="flex flex-col gap-1">
          <div>
            <CheckChip checked={together} onChange={() => setTogether(!together)} readOnly={state.busy}>
              {words.together}
            </CheckChip>
          </div>
          <p className="max-w-[80ch] text-[15px] leading-[1.5] text-muted">{words.togetherHint}</p>
        </div>
      ) : null}
      <div className="grid gap-x-6 gap-y-4 sm:grid-cols-[minmax(0,1fr)_11.5rem]">
        <SelectField id="upload-from" label={words.from} value={gone ? GONE : from} onChange={(e) => setFrom(e.target.value)} error={gone ? words.errors.person : null} width="w-full">
          {gone ? (
            <option value={GONE} disabled>
              {words.fromAgain}
            </option>
          ) : null}
          <option value="">{words.fromNobody}</option>
          {people.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </SelectField>
        <TextField id="upload-day" label={words.day} type="date" min={earliest} max={today} value={day} onChange={(e) => setDay(e.target.value)} readOnly={state.busy} width={WIDTH.date} />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <PrimaryButton type="submit" busy={state.busy}>
          {words.send}
        </PrimaryButton>
        {state.progress ? (
          <p role="status" className="text-[15px] text-muted">
            {state.progress}
          </p>
        ) : null}
        {state.done ? (
          <p role="status" className="text-[15px] text-muted">
            {state.done}
          </p>
        ) : null}
      </div>
      {state.problems.length > 0 ? (
        <ul role="alert" className="flex flex-col gap-1 text-[15px] text-primary-hover">
          {state.problems.map((p, i) => (
            <li key={i} className="[overflow-wrap:anywhere]">
              {p}
            </li>
          ))}
        </ul>
      ) : null}
    </form>
  );
}
