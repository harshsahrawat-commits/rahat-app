"use client";

/**
 * The one or two things a tap needs beside the tap itself (docs/transport.md,
 * "The marshal's page"): to whom a child is handed, at which stop, and why it
 * is another one than the child's own. The person is the last press, so
 * handing a child over at their own stop is two taps in all.
 */

import { useState } from "react";
import { asksStop, needsWhy, usualStop, type ChildTap, type Rider, type RouteToday, type Safety } from "@/lib/transport/bus-day";
import { BUS_TAP_WORDS as words } from "@/lib/transport/bus-tap-words";
import { REASON_MAX } from "@/lib/transport/form";
import { BOX, FILLED, LABEL, NOTE, OUTLINED } from "./look";
import type { NewTap } from "./use-bus-day";

const SCHOOL = "school";
/** As long as the database keeps a name of who took a child back (bus_tap()). */
const WHOM_MAX = 100;

export default function TapForm({
  rider,
  what,
  route,
  safety,
  onTap,
  onCancel,
}: {
  rider: Rider;
  what: ChildTap;
  route: RouteToday;
  safety: Safety | null;
  onTap: (tap: NewTap) => void;
  onCancel: () => void;
}) {
  const usual = usualStop(rider, what, route.phase);
  const [chosen, setChosen] = useState(usual === undefined ? "" : (usual ?? SCHOOL));
  const [why, setWhy] = useState("");
  const [whom, setWhom] = useState("");
  const stop = chosen === SCHOOL || chosen === "" ? null : chosen;
  const asksWhy = chosen !== "" && needsWhy(rider, what, stop);
  const ready = chosen !== "" && (!asksWhy || why.trim() !== "") && (what !== "back_at_school" || whom.trim() !== "");
  const own = route.stops.find((s) => s.id === rider.stop);

  const send = (more: Partial<NewTap> = {}) => {
    if (!ready) return;
    onTap({
      route: rider.route,
      trip: rider.trip,
      what,
      who: rider.id,
      ...(stop === null ? {} : { stop }),
      ...(asksWhy ? { note: why.trim() } : {}),
      ...(what === "back_at_school" ? { with: whom.trim() } : {}),
      ...more,
    });
  };

  return (
    <form
      className="mt-3 flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (what !== "handed") send();
      }}
    >
      {asksStop(rider, what, route.phase) ? (
        <label className="flex flex-col gap-1">
          <span className={LABEL}>{words.stop}</span>
          <select value={chosen} onChange={(e) => setChosen(e.target.value)} className={BOX}>
            {chosen === "" ? <option value="">{words.whichStop}</option> : null}
            {rider.trip === "to_school" && what === "off" ? <option value={SCHOOL}>{words.theSchool}</option> : null}
            {route.stops.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      {asksWhy ? (
        <label className="flex flex-col gap-1">
          <span className={LABEL}>{words.why}</span>
          <input value={why} onChange={(e) => setWhy(e.target.value)} maxLength={REASON_MAX} className={BOX} />
          <span className={NOTE}>{rider.trip === "to_school" ? words.beforeSchool(rider.name) : own ? words.otherStop(rider.name, own.name) : words.notKnown}</span>
        </label>
      ) : null}
      {what === "back_at_school" ? (
        <label className="flex flex-col gap-1">
          <span className={LABEL}>{words.whom}</span>
          <input value={whom} onChange={(e) => setWhom(e.target.value)} maxLength={WHOM_MAX} className={BOX} />
          <span className={NOTE}>{words.whomNote}</span>
        </label>
      ) : null}
      {what === "handed" ? (
        safety === null ? (
          <p className={NOTE}>{words.collectorsLater}</p>
        ) : safety.mayCollect.length === 0 ? (
          <p className="text-[16px] text-error">{words.nobodyMayCollect}</p>
        ) : (
          <>
            <p className={NOTE}>{words.toWhom}</p>
            {safety.mayCollect.map((c) => (
              <button key={c.id} type="button" disabled={!ready} onClick={() => send({ [c.kind]: c.id })} className={`${FILLED} w-full py-2`}>
                <span className="min-w-0 break-words">{words.person(c.name, c.relation)}</span>
              </button>
            ))}
          </>
        )
      ) : null}
      <div className="grid grid-cols-2 gap-2">
        {what === "handed" ? null : (
          <button type="submit" disabled={!ready} className={FILLED}>
            {words.save}
          </button>
        )}
        <button type="button" onClick={onCancel} className={OUTLINED}>
          {words.cancel}
        </button>
      </div>
    </form>
  );
}
