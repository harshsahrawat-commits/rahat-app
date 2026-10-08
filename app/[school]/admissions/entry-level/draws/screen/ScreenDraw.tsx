"use client";

/**
 * Drawing a draw held on screen (docs/admissions.md, step 20), on the screen
 * the parents watch in the hall: where the video is kept and who was present
 * are typed first (and, to draw again, why), then the number the parents
 * made; "Draw…" is asked once more, and Rahat saves the order the moment it
 * draws it (draw_entry_on_screen), so a draw is never run again quietly. The
 * page then opens again by a full page load, showing the order, as accepting
 * does (#252).
 */

import { useState } from "react";
import { PrimaryButton, TextButton } from "@/app/[school]/admin/ui/buttons";
import { FormMessage, TextAreaField, TextField, WIDTH } from "@/app/[school]/admin/ui/fields";
import { useSetupAction } from "@/app/[school]/admin/ui/useSetupAction";
import { drawOnScreen } from "@/app/actions/entry-draws";
import { screenNumber } from "@/lib/admissions/entry-draws";
import type { Terms } from "@/lib/terms";
import { drawsCopy } from "../copy";

export default function ScreenDraw({ school, drawId, again, lastVideo, terms }: { school: string; drawId: string; again: boolean; lastVideo: string; terms: Terms }) {
  const words = drawsCopy(terms).screen;
  const action = useSetupAction();
  const [open, setOpen] = useState(!again);
  const [video, setVideo] = useState(lastVideo);
  const [present, setPresent] = useState("");
  const [reason, setReason] = useState("");
  const [typed, setTyped] = useState("");
  const [asking, setAsking] = useState(false);
  const number = screenNumber(typed);
  const ready = number !== null && video.trim().length > 0 && (!again || reason.trim().length > 0);

  if (!open) {
    return (
      <div>
        <TextButton type="button" onClick={() => setOpen(true)}>
          {words.again}
        </TextButton>
      </div>
    );
  }
  return (
    <section className="flex flex-col gap-5 rounded-xl border border-border bg-surface p-6" aria-labelledby="before-heading">
      <h2 id="before-heading" className="font-heading font-semibold text-text text-[26px] leading-[1.2]">
        {words.before}
      </h2>
      <TextField id="screen-video" label={words.video} hint={words.videoHint} value={video} onChange={(e) => setVideo(e.target.value)} width={WIDTH.wide} />
      <TextAreaField id="screen-present" label={words.present} hint={words.presentHint} value={present} onChange={(e) => setPresent(e.target.value)} rows={2} width={WIDTH.wide} />
      {again ? (
        <TextAreaField id="screen-reason" label={words.reason} hint={words.reasonHint} value={reason} onChange={(e) => setReason(e.target.value)} rows={2} width={WIDTH.wide} />
      ) : null}
      <TextField
        id="screen-number"
        label={words.number}
        hint={words.numberHint}
        value={typed}
        inputMode="numeric"
        autoComplete="off"
        onChange={(e) => setTyped(e.target.value.slice(0, 20))}
        className="!text-[32px] tracking-[0.3em] tabular-nums"
        width="w-[22rem]"
      />
      {!asking ? (
        <div className="flex flex-wrap items-center gap-3">
          <PrimaryButton type="button" disabled={!ready} onClick={() => setAsking(true)}>
            {words.draw}
          </PrimaryButton>
          {again ? (
            <TextButton type="button" onClick={() => setOpen(false)}>
              {words.cancel}
            </TextButton>
          ) : null}
        </div>
      ) : (
        <div className="flex flex-col items-start gap-3 rounded-lg border border-edge bg-bg p-4">
          <p className="max-w-[60ch] text-[18px] text-text">{words.ask(number ?? "")}</p>
          <div className="flex flex-wrap items-center gap-3">
            <PrimaryButton
              type="button"
              busy={action.pending}
              onClick={() =>
                action.run(() => drawOnScreen(school, drawId, number ?? "", video, present, reason), {
                  onDone: () => window.location.assign(window.location.href),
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
    </section>
  );
}
