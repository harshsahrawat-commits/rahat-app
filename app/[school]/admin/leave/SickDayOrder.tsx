"use client";

/**
 * School set-up › Leave, "A sick day" (docs/leave.md, decision 3): when
 * someone presses "Can't come" today, that day comes off their paid leave by
 * itself, from the kinds chosen here in order (Casual first, then Medical,
 * as every school starts), and is leave without pay once those days are
 * used up. Only paid kinds with so many days a year may be chosen; the
 * database takes the day from the first that still has it
 * (staff_absences_make_leave).
 */

import { useId, useState } from "react";
import { saveSickDayOrder } from "@/app/actions/setup-leave";
import { sickDayOrder, sickDayPlaces, takesSickDays, type LeaveType } from "@/lib/leave/types";
import type { Terms } from "@/lib/terms";
import { PrimaryButton } from "../ui/buttons";
import { FormMessage, SelectField, WIDTH } from "../ui/fields";
import { useSetupAction } from "../ui/useSetupAction";
import { leaveSetupCopy } from "./copy";

export default function SickDayOrder({
  school,
  terms,
  types,
}: {
  school: string;
  /** The school's words for Class and Section. The copy is made here, in the browser: its small functions can't cross from the server page. */
  terms: Terms;
  types: LeaveType[];
}) {
  const c = leaveSetupCopy(terms).sick;
  const eligible = types.filter(takesSickDays);
  const storedPlaces = (): Record<string, string> => {
    const now = sickDayPlaces(types);
    return Object.fromEntries(eligible.map((t) => [t.id, now.has(t.id) ? String(now.get(t.id)) : ""]));
  };
  const [places, setPlaces] = useState(storedPlaces);
  // When the stored order or the kinds that may be chosen change (this save,
  // or a kind edited or retired above), the boxes take the stored places
  // again. Done here and not with a `key` on this part, which would also
  // throw away "Order saved." the moment the page redraws after the save.
  const stored = types.map((t) => `${t.id}:${t.emergencyOrder ?? ""}:${t.paid}:${t.allowance}:${t.retired}`).join(",");
  const [shown, setShown] = useState(stored);
  if (shown !== stored) {
    setShown(stored);
    setPlaces(storedPlaces());
  }
  const action = useSetupAction();
  const idBase = useId();
  const chosen = Object.values(places).filter((p) => p !== "").length;

  return (
    <section aria-labelledby="leave-sick-day" className="mt-16 min-w-0">
      <h2 id="leave-sick-day" className="font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight">
        {c.heading}
      </h2>
      <p className="mt-3 max-w-[60ch] text-[15px] leading-[1.55] text-muted">{c.intro}</p>
      {eligible.length === 0 ? (
        <p className="mt-6 text-[15px] leading-[1.55] text-muted">{c.noKinds}</p>
      ) : (
        <form
          className="mt-6 flex max-w-[48rem] flex-col gap-5"
          onSubmit={(e) => {
            e.preventDefault();
            if (action.pending) return;
            const chosenPlaces = Object.fromEntries(
              Object.entries(places).map(([id, p]) => [id, p === "" ? null : Number(p)] as const),
            );
            // The places close up when saved (First and Third become First and
            // Second), and a save that changes nothing redraws nothing, so
            // after a save the boxes are set to what was saved.
            const saved = sickDayOrder(types, chosenPlaces);
            action.run(() => saveSickDayOrder(school, chosenPlaces), {
              doneMessage: c.saved,
              onDone: () => {
                if (saved) setPlaces(Object.fromEntries(eligible.map((t) => [t.id, saved.includes(t.id) ? String(saved.indexOf(t.id) + 1) : ""])));
              },
            });
          }}
        >
          <div className="grid gap-4 @min-[40rem]:grid-cols-2">
            {eligible.map((t) => (
              <SelectField
                key={t.id}
                id={`${idBase}-${t.id}`}
                label={t.name}
                aria-label={c.placeLabel(t.name)}
                value={places[t.id] ?? ""}
                onChange={(e) => setPlaces((p) => ({ ...p, [t.id]: e.target.value }))}
                width={WIDTH.name}
              >
                <option value="">{c.never}</option>
                {eligible.map((_, i) => (
                  <option key={i} value={String(i + 1)}>
                    {c.place(i + 1)}
                  </option>
                ))}
              </SelectField>
            ))}
          </div>
          {chosen === 0 ? <p className="text-[15px] leading-[1.55] text-muted">{c.noneChosen}</p> : null}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <PrimaryButton type="submit" busy={action.pending}>
              {action.pending ? c.saving : c.save}
            </PrimaryButton>
            <FormMessage error={action.error} done={action.done} />
          </div>
        </form>
      )}
    </section>
  );
}
