"use client";

/**
 * One draw of lots (docs/admissions.md, steps 19 and 20): when, where and how
 * it is held, the notice it sent, its slips (one per child or set of twins,
 * with a link to print them for a draw with slips), the order recorded,
 * newest first, and, for whoever admits children from the draw's day, the
 * recorder; a draw held on screen links to its screen instead. As each slip is read out the office
 * presses that child; Rahat numbers them, with "Take back the last". Saving
 * is asked once more, because a recorded draw is fixed; recording it again
 * needs a reason, and both results stay. The action revalidates the school's
 * pages (useSetupAction, which also wakes a redraw Next.js 15.5 leaves stuck,
 * #252).
 */

import Link from "next/link";
import { useState } from "react";
import { PrimaryButton, SecondaryButton, TextButton } from "@/app/[school]/admin/ui/buttons";
import { FormMessage, TextAreaField, TextField, WIDTH } from "@/app/[school]/admin/ui/fields";
import { useSetupAction } from "@/app/[school]/admin/ui/useSetupAction";
import { recordDraw } from "@/app/actions/entry-draws";
import { receivedAt } from "@/lib/admissions/applications";
import type { DrawView } from "@/lib/admissions/entry-draw-read";
import { drawSlip, drawWhen, istParts, orderComplete, undoSlip, type Slip } from "@/lib/admissions/entry-draws";
import type { Terms } from "@/lib/terms";
import { drawsCopy, type DrawsCopy } from "./copy";

const slipName = (s: Slip) => s.names.join(" and ");

export default function DrawCard({
  school,
  draw,
  slipsHref,
  screenHref,
  decides,
  dayReached,
  dayLabel,
  terms,
}: {
  school: string;
  draw: DrawView;
  slipsHref: string;
  /** The draw's screen, for a draw held on screen (step 20). */
  screenHref: string;
  /** Whoever admits children, while the list is not published. */
  decides: boolean;
  /** The draw's day has come, in India. */
  dayReached: boolean;
  dayLabel: string;
  terms: Terms;
}) {
  const copy = drawsCopy(terms);
  const [recording, setRecording] = useState(false);
  // The save lives on the card, not in the recorder that closes as it saves:
  // its hook keeps waking a redraw Next.js 15.5 leaves stuck (#252), and the
  // card says it was saved.
  const action = useSetupAction();
  const [saved, setSaved] = useState(false);
  const start = () => {
    setSaved(false);
    action.setError(null);
    setRecording(true);
  };
  const latest = draw.results[0] ?? null;
  const onScreen = draw.method === "on_screen";

  return (
    <article className="flex flex-col gap-4 rounded-xl border border-border bg-surface p-6">
      <div className="flex flex-col gap-1">
        <h3 className="font-heading font-semibold text-text text-[22px] leading-[1.3]">{copy.block(draw.block)}</h3>
        <p className="text-[18px] text-text">{copy.draw.when(drawWhen(draw.heldAt), draw.place)}</p>
        <p className="text-[15px] text-text">{copy.draw.held[draw.method]}</p>
        <p className="text-[15px] text-muted">
          {draw.notice ? copy.draw.notice(draw.notice.sent, draw.notice.failed, receivedAt(draw.notice.at)) : copy.draw.noNotice}
          {draw.scheduledBy ? ` ${copy.draw.scheduledBy(draw.scheduledBy)}` : ""}
        </p>
      </div>

      {latest ? (
        <Result result={latest} copy={copy} />
      ) : (
        <div className="flex flex-col gap-2">
          <p className="text-[15px] font-medium text-muted">{copy.draw.children(draw.slips.length)}</p>
          <ul className="flex flex-wrap gap-2">
            {draw.slips.map((s) => (
              <li key={s.key} className="rounded-md border border-edge bg-bg px-3 py-2 text-[15px] text-text">
                {slipName(s)}
                {s.names.length > 1 ? <span className="text-muted"> ({copy.draw.twins})</span> : null}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
        {onScreen ? (
          decides ? (
            dayReached ? (
              <Link href={screenHref} className="text-[18px] font-medium text-text underline underline-offset-4 decoration-muted/60 hover:decoration-text">
                {latest ? copy.draw.screenAgain : copy.draw.screen}
              </Link>
            ) : latest ? null : (
              <p className="text-[15px] text-muted">{copy.draw.screenNotYet(dayLabel)}</p>
            )
          ) : null
        ) : (
          <Link href={slipsHref} className="text-[15px] text-text underline underline-offset-4 decoration-muted/60 hover:decoration-text">
            {copy.draw.slips}
          </Link>
        )}
        {!onScreen && decides && !recording ? (
          dayReached ? (
            latest ? (
              <TextButton type="button" onClick={start}>
                {copy.draw.recordAgain}
              </TextButton>
            ) : (
              <SecondaryButton type="button" onClick={start}>
                {copy.draw.record}
              </SecondaryButton>
            )
          ) : latest ? null : (
            <p className="text-[15px] text-muted">{copy.draw.notYet(dayLabel)}</p>
          )
        ) : null}
      </div>

      {recording ? (
        <Recorder
          school={school}
          action={action}
          draw={draw}
          again={latest !== null}
          copy={copy}
          onClose={() => setRecording(false)}
          onSaved={() => {
            setRecording(false);
            setSaved(true);
          }}
        />
      ) : null}
      <FormMessage done={saved ? copy.recorder.done : null} />

      {draw.results.length > 1 ? (
        <details className="text-[15px]">
          <summary className="min-h-[44px] cursor-pointer text-muted">{copy.result.earlier}</summary>
          <div className="mt-2 flex flex-col gap-4">
            {draw.results.slice(1).map((r, i) => (
              <div key={r.id} className="flex flex-col gap-1">
                <p className="text-muted">{copy.result.replaced(draw.results[i]!.reason ?? "")}</p>
                <Result result={r} copy={copy} />
              </div>
            ))}
          </div>
        </details>
      ) : null}
    </article>
  );
}

function Result({ result, copy }: { result: DrawView["results"][number]; copy: DrawsCopy }) {
  return (
    <div className="flex flex-col gap-2">
      <p className="text-[15px] font-medium text-muted">{copy.result.heading}</p>
      <ol className="flex flex-col gap-1">
        {result.order.map((s, i) => (
          <li key={s.key} className="flex gap-3 text-[18px] text-text">
            <span className="w-8 shrink-0 text-right tabular-nums text-muted">{i + 1}.</span>
            <span>
              {slipName(s)}
              {s.names.length > 1 ? <span className="text-muted"> ({copy.draw.twins})</span> : null}
            </span>
          </li>
        ))}
      </ol>
      <p className="text-[15px] text-muted">
        {copy.result.held(drawWhen(result.heldAt))} {copy.result.recorded(result.recordedBy, receivedAt(result.recordedAt))}
      </p>
      {result.seed ? <p className="text-[15px] text-text">{copy.result.number(result.seed)}</p> : null}
      <p className="text-[15px] text-muted">{copy.result.video(result.video)}</p>
      {result.present ? <p className="text-[15px] text-muted">{copy.result.present(result.present)}</p> : null}
    </div>
  );
}

function Recorder({
  school,
  action,
  draw,
  again,
  copy,
  onClose,
  onSaved,
}: {
  school: string;
  action: ReturnType<typeof useSetupAction>;
  draw: DrawView;
  again: boolean;
  copy: DrawsCopy;
  onClose: () => void;
  onSaved: () => void;
}) {
  const words = copy.recorder;
  const start = istParts(draw.heldAt);
  const [order, setOrder] = useState<string[]>([]);
  const [date, setDate] = useState(start.date);
  const [time, setTime] = useState(start.time);
  const [video, setVideo] = useState(again ? (draw.results[0]?.video ?? "") : "");
  const [present, setPresent] = useState("");
  const [reason, setReason] = useState("");
  const [asking, setAsking] = useState(false);
  const left = draw.slips.filter((s) => !order.includes(s.key));
  const drawn = order.map((k) => draw.slips.find((s) => s.key === k)!).filter(Boolean);
  const ready = orderComplete(order, draw.slips) && video.trim().length > 0 && (!again || reason.trim().length > 0);

  return (
    <div className="flex flex-col gap-5 rounded-lg border border-edge bg-bg p-5">
      <p className="max-w-[60ch] text-[15px] leading-[1.5] text-muted">{words.intro}</p>
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="flex flex-col gap-2">
          <p className="text-[15px] font-medium text-text">{words.left}</p>
          {left.length === 0 ? (
            <p className="text-[15px] text-muted">{words.none}</p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {left.map((s) => (
                <SecondaryButton key={s.key} type="button" onClick={() => setOrder((o) => drawSlip(o, s.key))}>
                  {slipName(s)}
                </SecondaryButton>
              ))}
            </div>
          )}
        </div>
        <div className="flex flex-col gap-2">
          <p className="text-[15px] font-medium text-text">{words.drawn}</p>
          {drawn.length === 0 ? (
            <p className="text-[15px] text-muted">{words.none}</p>
          ) : (
            <ol className="flex flex-col gap-1">
              {drawn.map((s, i) => (
                <li key={s.key} className="flex gap-3 text-[18px] text-text">
                  <span className="w-8 shrink-0 text-right tabular-nums text-muted">{i + 1}.</span>
                  <span>{slipName(s)}</span>
                </li>
              ))}
            </ol>
          )}
          {drawn.length > 0 ? (
            <div>
              <TextButton type="button" onClick={() => setOrder((o) => undoSlip(o))}>
                {words.undo}
              </TextButton>
            </div>
          ) : null}
        </div>
      </div>
      <div className="flex flex-wrap items-end gap-4">
        <TextField id={`held-date-${draw.id}`} label={words.heldOn} type="date" value={date} onChange={(e) => setDate(e.target.value)} width={WIDTH.date} />
        <TextField id={`held-time-${draw.id}`} label={words.heldAt} type="time" value={time} onChange={(e) => setTime(e.target.value)} width="w-[9rem]" />
      </div>
      <TextField id={`video-${draw.id}`} label={words.video} hint={words.videoHint} value={video} onChange={(e) => setVideo(e.target.value)} width={WIDTH.wide} />
      <TextAreaField id={`present-${draw.id}`} label={words.present} hint={words.presentHint} value={present} onChange={(e) => setPresent(e.target.value)} rows={2} width={WIDTH.wide} />
      {again ? (
        <TextAreaField id={`reason-${draw.id}`} label={words.reason} hint={words.reasonHint} value={reason} onChange={(e) => setReason(e.target.value)} rows={2} width={WIDTH.wide} />
      ) : null}
      {!asking ? (
        <div className="flex flex-wrap items-center gap-3">
          <PrimaryButton type="button" disabled={!ready} onClick={() => setAsking(true)}>
            {words.save}
          </PrimaryButton>
          <TextButton type="button" onClick={onClose}>
            {words.cancel}
          </TextButton>
        </div>
      ) : (
        <div className="flex flex-col items-start gap-3">
          <p className="text-[18px] text-text">{words.ask}</p>
          <div className="flex flex-wrap items-center gap-3">
            <PrimaryButton
              type="button"
              busy={action.pending}
              onClick={() =>
                action.run(() => recordDraw(school, draw.id, order, date, time, video, present, reason), {
                  onDone: onSaved,
                })
              }
            >
              {words.yes}
            </PrimaryButton>
            <TextButton type="button" onClick={() => setAsking(false)}>
              {words.cancel}
            </TextButton>
          </div>
        </div>
      )}
      <FormMessage error={action.error} />
    </div>
  );
}
