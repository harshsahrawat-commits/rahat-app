"use client";

/**
 * Scheduling the draws of an entry Class's list (docs/admissions.md, steps 19
 * and 20): one date, time and place for every draw the list needs (or a new
 * time for those not held yet), with paper slips or on screen, which the
 * families' email says. Asked once more, because it emails every family in the
 * draws; it warns when the draw is less than two days away, the notice Delhi
 * asks for. The action revalidates the school's pages (useSetupAction, which
 * also wakes a redraw Next.js 15.5 leaves stuck, #252).
 */

import { useState } from "react";
import { PrimaryButton, TextButton } from "@/app/[school]/admin/ui/buttons";
import { ChoiceGroup, FormMessage, TextField, WIDTH } from "@/app/[school]/admin/ui/fields";
import { useSetupAction } from "@/app/[school]/admin/ui/useSetupAction";
import { scheduleDraws } from "@/app/actions/entry-draws";
import { drawWhen, enoughNotice, istMoment, type DrawMethod } from "@/lib/admissions/entry-draws";
import type { Terms } from "@/lib/terms";
import { drawsCopy } from "./copy";

export default function ScheduleForm({
  school,
  schemeId,
  classLevelId,
  initial,
  terms,
}: {
  school: string;
  schemeId: string;
  classLevelId: string;
  initial: { date: string; time: string; place: string; method: DrawMethod };
  terms: Terms;
}) {
  const copy = drawsCopy(terms).schedule;
  const action = useSetupAction();
  const [date, setDate] = useState(initial.date);
  const [time, setTime] = useState(initial.time);
  const [place, setPlace] = useState(initial.place);
  const [method, setMethod] = useState<DrawMethod>(initial.method);
  const [asking, setAsking] = useState(false);
  const at = istMoment(date, time);
  const ready = at !== null && place.trim().length > 0;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end gap-4">
        <TextField id="draw-date" label={copy.date} type="date" value={date} onChange={(e) => setDate(e.target.value)} width={WIDTH.date} />
        <TextField id="draw-time" label={copy.time} type="time" value={time} onChange={(e) => setTime(e.target.value)} width="w-[9rem]" />
        <TextField id="draw-place" label={copy.place} hint={copy.placeHint} value={place} onChange={(e) => setPlace(e.target.value)} />
      </div>
      <div className="max-w-[48rem]">
        <ChoiceGroup
          name="draw-method"
          legend={copy.method}
          options={(["physical", "on_screen"] as const).map((m) => ({ value: m, label: copy.methods[m].label, description: copy.methods[m].description }))}
          value={method}
          onChange={(v) => setMethod(v as DrawMethod)}
        />
      </div>
      {!asking ? (
        <div>
          <PrimaryButton type="button" disabled={!ready} onClick={() => setAsking(true)}>
            {copy.button}
          </PrimaryButton>
        </div>
      ) : (
        <div className="flex max-w-[44rem] flex-col items-start gap-3 rounded-lg border border-edge bg-bg p-4">
          <p className="text-[18px] text-text">{at ? copy.ask(drawWhen(at), place.trim(), method === "on_screen") : null}</p>
          {at && !enoughNotice(at) ? <p className="text-[15px] font-medium text-text">{copy.shortNotice}</p> : null}
          <div className="flex flex-wrap items-center gap-3">
            <PrimaryButton
              type="button"
              busy={action.pending}
              onClick={() =>
                action.run(() => scheduleDraws(school, schemeId, classLevelId, date, time, place, method), {
                  doneMessage: (r) => copy.done(r.sent, r.failed),
                  onDone: () => setAsking(false),
                })
              }
            >
              {copy.yes}
            </PrimaryButton>
            <TextButton type="button" onClick={() => setAsking(false)}>
              {copy.cancel}
            </TextButton>
          </div>
        </div>
      )}
      <FormMessage error={action.error} done={action.done} />
    </div>
  );
}
