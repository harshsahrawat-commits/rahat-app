"use client";

/**
 * The school's year planner on School set-up's Calendar page (the school
 * calendar flow, step 3; the owner's answer 1a of 30 October 2026).
 *
 *  - PlannerUpload: the planner on file (the newest upload, the earlier ones
 *    kept as records) and the upload: one PDF or up to three photos go
 *    straight to storage through one-time links, as the book lists do, and
 *    Rahat reads them (app/actions/setup-calendar.ts, readPlanner).
 *  - PlannerReview: what Rahat read, month by month, each line ticked unless
 *    it is already in the calendar or names no Class Rahat could match, with
 *    what it was unsure of said beside it. The admin unticks, changes (the
 *    calendar's own day form, checked here and again on saving) and adds the
 *    rest in one save; the school's Saturdays come with it when they start
 *    the calendar or the planner gives others.
 *
 * Keyboard and screen readers: the review's heading takes the focus when it
 * opens; closing it returns the focus to the upload button; the reading's
 * progress is announced.
 */

import { useEffect, useRef, useState, type Ref } from "react";
import { plannerUploadLinks, readPlanner, savePlannerDays } from "@/app/actions/setup-calendar";
import type { DayKind } from "@/lib/calendar/days";
import { tickedAtFirst, type PlannerDay, type PlannerReading } from "@/lib/calendar/planner";
import { dayInWords, rangeInWords } from "@/lib/school/dates";
import type { SetupResult } from "@/lib/school/setup-result";
import { ACCEPT, asTaken, GUIDE_BUCKET, pagesProblem } from "@/lib/school/welcome-guide-rules";
import { createClient } from "@/lib/supabase/client";
import { PrimaryButton, SecondaryButton, TextButton } from "../ui/buttons";
import { ChoiceGroup, FormMessage } from "../ui/fields";
import { useSetupAction } from "../ui/useSetupAction";
import type { CalendarCopy } from "./copy";
import { checkDayFields, outsideSession } from "./day-check";
import { DayForm, H2, H3, saturdayOptions } from "./DayForm";
import { classRuns, listInWords, monthInWords } from "./helpers";
import type { CalendarView, PlannerFileView } from "./view";

/** A reading waiting for the admin's review. */
export type ReadPlanner = { fileId: string; reading: PlannerReading };

const LINK = "underline underline-offset-4 decoration-muted/60 hover:decoration-text";

function PageLinks({ file, copy }: { file: PlannerFileView; copy: CalendarCopy }) {
  if (file.erased) return <span className="text-muted">{copy.planner.erased}</span>;
  return (
    <span className="flex flex-wrap gap-x-4 gap-y-1">
      {file.pages.map((p) =>
        p.url ? (
          <a key={p.n} href={p.url} target="_blank" rel="noreferrer" className={LINK}>
            {copy.planner.open(p.n, file.pages.length)}
          </a>
        ) : null,
      )}
    </span>
  );
}

// ─── the upload ──────────────────────────────────────────────────────────────

export function PlannerUpload({
  ref,
  school,
  view,
  copy,
  added,
  onRead,
}: {
  ref?: Ref<HTMLButtonElement>;
  school: string;
  view: CalendarView;
  copy: CalendarCopy;
  /** What the last review added, said once it has closed. */
  added: string | null;
  onRead: (read: ReadPlanner) => void;
}) {
  const action = useSetupAction();
  const [open, setOpen] = useState(false);
  const [files, setFiles] = useState<File[]>([]);
  const [stage, setStage] = useState<{ done: number; total: number } | "reading" | null>(null);
  const { planner } = view;
  const unlinked = [planner.current, ...planner.earlier].some((f) => f && !f.erased && f.pages.some((p) => !p.url));
  const linked = [planner.current, ...planner.earlier].some((f) => f && !f.erased);

  function upload() {
    const problem = pagesProblem(files.map((f) => ({ type: f.type, size: f.size })));
    if (problem) {
      action.setError(copy.errors.files[problem]);
      return;
    }
    action.run(
      async () => {
        const start = await plannerUploadLinks(school, { sessionId: view.session.id, files: files.map((f) => ({ type: f.type, size: f.size })) });
        if (!start.ok) return start;
        const storage = createClient().storage.from(GUIDE_BUCKET);
        setStage({ done: 0, total: start.links.length });
        for (const [i, link] of start.links.entries()) {
          const file = files[i]!;
          try {
            const { error } = await storage.uploadToSignedUrl(link.path, link.token, file, { contentType: file.type });
            if (error && !/exists/i.test(error.message)) throw error;
          } catch {
            setStage(null);
            return { ok: false as const, error: copy.errors.uploadFailed };
          }
          setStage({ done: i + 1, total: start.links.length });
        }
        setStage("reading");
        const read = await readPlanner(school, { sessionId: view.session.id, fileId: start.fileId });
        setStage(null);
        return read;
      },
      {
        onDone: (read) => {
          setOpen(false);
          setFiles([]);
          onRead({ fileId: read.fileId, reading: read.reading });
        },
      },
    );
  }

  const label = stage === "reading" ? copy.planner.reading : stage ? copy.planner.uploading(stage.done, stage.total) : copy.planner.submit;

  return (
    <section aria-labelledby="calendar-planner" className="mt-10 rounded-md border border-border bg-surface p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-x-10 gap-y-4">
        <div className="min-w-0 max-w-[60rem]">
          <h2 id="calendar-planner" className={H2}>
            {copy.planner.heading}
          </h2>
          <p className="mt-2 text-[15px] leading-[1.55] text-muted">{copy.planner.intro}</p>
          {planner.current ? (
            <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[15px] text-text">
              <span>{copy.planner.current(planner.current.pages.length, planner.current.uploadedWords)}</span>
              <PageLinks file={planner.current} copy={copy} />
            </p>
          ) : (
            <p className="mt-3 text-[15px] text-muted">{copy.planner.none}</p>
          )}
          {planner.earlier.length > 0 ? (
            <details className="mt-2 text-[15px] text-muted">
              <summary className="cursor-pointer">{copy.planner.earlier(planner.earlier.length)}</summary>
              <ul className="mt-2 flex flex-col gap-1">
                {planner.earlier.map((f, i) => (
                  <li key={i} className="flex flex-wrap gap-x-4">
                    <span>{copy.planner.earlierItem(f.uploadedWords, f.pages.length)}</span>
                    <PageLinks file={f} copy={copy} />
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
          {planner.current && linked ? (
            <p className="mt-2 text-[15px] text-muted">{unlinked ? copy.planner.couldntOpen : copy.planner.linksNote}</p>
          ) : null}
        </div>
        {open ? null : (
          <SecondaryButton
            ref={ref}
            type="button"
            busy={action.pending}
            onClick={() => {
              setOpen(true);
              action.setError(null);
            }}
          >
            {planner.current ? copy.planner.uploadNew : copy.planner.upload}
          </SecondaryButton>
        )}
      </div>

      {open ? (
        <div className="mt-4 flex flex-col gap-3 rounded-md border border-border bg-bg p-4">
          <label className="flex flex-col gap-1 text-[15px] font-medium text-text" htmlFor="calendar-planner-file">
            {copy.planner.choose}
            <span className="text-[15px] font-normal text-muted">{copy.planner.chooseHint}</span>
          </label>
          <input
            id="calendar-planner-file"
            type="file"
            accept={ACCEPT}
            multiple
            disabled={action.pending}
            onChange={(e) => {
              setFiles(Array.from(e.target.files ?? [], asTaken));
              action.setError(null);
            }}
            className="text-[15px] text-text file:mr-4 file:rounded-md file:border file:border-border file:bg-surface file:px-4 file:py-2 file:text-text"
          />
          <div className="flex flex-wrap items-center gap-3">
            <PrimaryButton type="button" busy={action.pending} onClick={upload}>
              {label}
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
              {copy.planner.cancel}
            </SecondaryButton>
          </div>
          <p role="status" className="text-[15px] text-muted">
            {stage === "reading" ? copy.planner.readingHint : ""}
          </p>
          <FormMessage error={action.error} />
        </div>
      ) : (
        <>
          {added ? (
            <p role="status" className="mt-3 text-[15px] text-text">
              {added}
            </p>
          ) : null}
          <FormMessage error={action.error} />
        </>
      )}
    </section>
  );
}

// ─── the review ──────────────────────────────────────────────────────────────

/** A line of the review: a day Rahat read, as the admin has left it. */
type ReviewLine = PlannerDay & { ticked: boolean; marksDueOn: string | null };

export function PlannerReview({
  school,
  view,
  copy,
  read,
  onClose,
}: {
  school: string;
  view: CalendarView;
  copy: CalendarCopy;
  read: ReadPlanner;
  /** With what was added, in words, or null when closed without adding. */
  onClose: (added: string | null) => void;
}) {
  const { reading, fileId } = read;
  const started = view.saturdays !== null;
  // The Saturdays are asked when they start the calendar, or when the planner gives others.
  const askSaturdays = !started || (reading.saturdays !== null && reading.saturdays !== view.saturdays);
  const [saturdays, setSaturdays] = useState<string>(askSaturdays ? (reading.saturdays ?? "") : "");
  const [lines, setLines] = useState<ReviewLine[]>(() => reading.days.map((d) => ({ ...d, ticked: tickedAtFirst(d), marksDueOn: null })));
  const [editing, setEditing] = useState<string | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const action = useSetupAction();

  useEffect(() => {
    heading.current?.focus();
  }, []);

  const ticked = lines.filter((l) => l.ticked);
  const months = [...new Set(lines.map((l) => l.startsOn.slice(0, 7)))].sort();

  function update(key: string, change: Partial<ReviewLine>) {
    setLines((now) => now.map((l) => (l.key === key ? { ...l, ...change } : l)));
  }

  function save() {
    if (!started && !saturdays) {
      action.setError(copy.errors.saturdays);
      return;
    }
    if (ticked.length === 0 && started && (!askSaturdays || saturdays === view.saturdays)) {
      action.setError(copy.review.nothingTicked);
      return;
    }
    action.run(
      () =>
        savePlannerDays(school, {
          sessionId: view.session.id,
          fileId,
          saturdays: askSaturdays ? saturdays : "",
          days: ticked.map((l) => ({
            kind: l.kind,
            name: l.name,
            startsOn: l.startsOn,
            endsOn: l.endsOn,
            wholeSchool: l.wholeSchool,
            classLevelIds: l.classLevelIds,
            marksDueOn: l.marksDueOn ?? "",
          })),
        }),
      { onDone: () => onClose(copy.review.added(ticked.length)) },
    );
  }

  return (
    <section aria-labelledby="planner-review" className="mt-10">
      <h2 id="planner-review" ref={heading} tabIndex={-1} className={H2}>
        {copy.review.heading(view.session.name)}
      </h2>
      <div className="mt-2 flex max-w-[60rem] flex-col gap-1 text-[15px] leading-[1.55] text-muted">
        <p>{copy.review.intro}</p>
        <p>
          {reading.days.length > 0 ? copy.review.found(reading.days.length) : copy.review.nothing}
          {reading.left > 0 ? ` ${copy.review.left(reading.left)}` : ""}
        </p>
      </div>

      {askSaturdays ? (
        <div className="mt-8 max-w-[60rem] rounded-md border border-border bg-surface p-5 sm:p-6">
          <ChoiceGroup
            name="planner-saturdays"
            legend={copy.saturdays.legend}
            hint={[
              reading.saturdays ? copy.review.saturdaysRead(copy.saturdays.options[reading.saturdays].short) : copy.review.saturdaysUnclear,
              view.saturdays ? copy.review.saturdaysNow(copy.saturdays.options[view.saturdays].short) : copy.review.saturdaysStart,
            ].join(" ")}
            options={saturdayOptions(copy)}
            value={saturdays}
            onChange={setSaturdays}
            readOnly={action.pending}
          />
        </div>
      ) : null}

      {lines.length > 0 ? (
        <div className="mt-8 flex flex-col divide-y divide-border rounded-md border border-border bg-surface">
          {months.map((key) => (
            <section key={key} aria-labelledby={`review-${key}`} className="px-5 py-4 sm:px-6">
              <h3 id={`review-${key}`} className={H3}>
                {monthInWords(key)}
              </h3>
              <ul className="mt-2 flex flex-col divide-y divide-border">
                {lines
                  .filter((l) => l.startsOn.slice(0, 7) === key)
                  .map((l) =>
                    editing === l.key ? (
                      <li key={l.key} className="py-3">
                        <h4 className="text-[15px] font-medium text-text">{copy.review.changeHeading(l.name)}</h4>
                        <DayForm
                          idPrefix={l.key}
                          calendar={view}
                          copy={copy}
                          initial={l}
                          submitLabel={copy.review.changeSave}
                          doneMessage={copy.review.changed}
                          save={async (input): Promise<SetupResult> => {
                            const checked = checkDayFields(input, copy);
                            if (!checked.ok) return checked;
                            const outside = outsideSession(input, view.session, copy);
                            if (outside) return outside;
                            update(l.key, {
                              kind: input.kind as DayKind,
                              name: checked.name,
                              startsOn: input.startsOn,
                              endsOn: input.endsOn,
                              wholeSchool: input.wholeSchool,
                              classLevelIds: [...input.classLevelIds],
                              marksDueOn: checked.marksDueOn,
                              flags: [],
                              note: null,
                              already: false,
                              noClasses: false,
                              ticked: true,
                            });
                            return { ok: true };
                          }}
                          onClose={() => setEditing(null)}
                        />
                      </li>
                    ) : (
                      <ReviewRow
                        key={l.key}
                        line={l}
                        view={view}
                        copy={copy}
                        readOnly={action.pending}
                        onTick={() => update(l.key, { ticked: !l.ticked })}
                        onChange={() => setEditing(l.key)}
                      />
                    ),
                  )}
              </ul>
            </section>
          ))}
        </div>
      ) : null}

      <div className="mt-6 flex flex-wrap items-center gap-3">
        <PrimaryButton type="button" busy={action.pending} onClick={save}>
          {action.pending ? copy.review.saving : ticked.length === 0 && !started ? copy.review.saveStart : copy.review.save(ticked.length)}
        </PrimaryButton>
        <TextButton type="button" onClick={() => onClose(null)}>
          {copy.review.close}
        </TextButton>
      </div>
      <FormMessage error={action.error} done={action.done} />
    </section>
  );
}

function ReviewRow({
  line,
  view,
  copy,
  readOnly,
  onTick,
  onChange,
}: {
  line: ReviewLine;
  view: CalendarView;
  copy: CalendarCopy;
  readOnly: boolean;
  onTick: () => void;
  onChange: () => void;
}) {
  const id = `${line.key}-tick`;
  const dates = line.startsOn === line.endsOn ? (dayInWords(line.startsOn) ?? line.startsOn) : rangeInWords(line.startsOn, line.endsOn);
  const who = line.wholeSchool ? copy.days.wholeSchool : line.classLevelIds.length > 0 ? listInWords(classRuns(new Set(line.classLevelIds), view.classes)) : null;
  const facts = [copy.kinds[line.kind].label, dates, ...(who ? [who] : [])];
  const f = copy.review.flags;
  const checks: string[] = [];
  if (line.flags.includes("unsure")) checks.push(line.note ? f.note(line.note) : f.unsure);
  if (line.noClasses) checks.push(f.noClasses);
  else if (line.flags.includes("classes")) checks.push(f.classes);
  if (line.flags.includes("oneDay")) checks.push(f.oneDay);
  if (line.flags.includes("cut")) checks.push(f.cut);

  return (
    <li className="flex flex-col gap-2 py-3 sm:flex-row sm:items-start sm:justify-between sm:gap-x-6">
      <div className="flex min-w-0 items-start gap-3">
        <input
          id={id}
          type="checkbox"
          checked={line.ticked}
          onChange={() => {
            if (!readOnly) onTick();
          }}
          aria-label={copy.review.tick(line.name)}
          className="mt-1.5 h-5 w-5 shrink-0 cursor-pointer accent-text"
        />
        <div className="min-w-0">
          <label htmlFor={id} className="cursor-pointer text-[18px] font-medium leading-[1.4] text-text">
            {line.name}
          </label>
          <p className="text-[15px] leading-[1.5] text-muted">
            {facts.map((fact, i) => (
              <span key={i}>
                {i > 0 ? (
                  <>
                    <span aria-hidden="true">{" · "}</span>
                    <span className="sr-only">, </span>
                  </>
                ) : null}
                {fact}
              </span>
            ))}
          </p>
          {line.marksDueOn ? <p className="text-[15px] leading-[1.5] text-text">{copy.days.marksDue(dayInWords(line.marksDueOn) ?? line.marksDueOn)}</p> : null}
          {checks.map((c, i) => (
            <p key={i} className="text-[15px] leading-[1.5] text-text">
              {c}
            </p>
          ))}
          {line.already ? <p className="text-[15px] leading-[1.5] text-muted">{f.already}</p> : null}
        </div>
      </div>
      <TextButton type="button" aria-label={copy.review.changeAria(line.name)} onClick={onChange} className="sm:shrink-0">
        {copy.review.change}
      </TextButton>
    </li>
  );
}
