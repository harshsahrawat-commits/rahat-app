"use client";

/**
 * A child who gets on without being on the list (docs/transport.md, "The
 * marshal's page"): the marshal writes the name and Class as the child says
 * them, because she cannot search the school's children, and Mr Khan
 * (Transport in-charge) says who it is.
 */

import { useState } from "react";
import type { RouteToday } from "@/lib/transport/bus-day";
import { BUS_TAP_WORDS as words } from "@/lib/transport/bus-tap-words";
import { REASON_MAX } from "@/lib/transport/form";
import { BOX, FILLED, LABEL, NOTE, OUTLINED } from "./look";
import type { NewTap } from "./use-bus-day";

export default function NotListed({ route, tap }: { route: RouteToday; tap: (...taps: NewTap[]) => boolean }) {
  const [open, setOpen] = useState(false);
  const [child, setChild] = useState("");
  const [stop, setStop] = useState("");
  // On the way home a child gets on at the school.
  const asksWhere = route.trip === "to_school";
  const ready = child.trim() !== "" && (!asksWhere || stop !== "");

  const close = () => {
    setOpen(false);
    setChild("");
    setStop("");
  };
  if (!open) {
    return (
      <div className="mt-4">
        <button type="button" onClick={() => setOpen(true)} className={`${OUTLINED} w-full sm:w-auto`}>
          {words.notListed}
        </button>
        <p className={`mt-1 ${NOTE}`}>{words.notListedNote}</p>
      </div>
    );
  }
  return (
    <form
      className="mt-4 flex flex-col gap-3 rounded-xl border border-dashed border-edge p-4 sm:max-w-[32rem]"
      onSubmit={(e) => {
        e.preventDefault();
        if (ready && tap({ route: route.id, trip: route.trip, what: "not_listed", note: child.trim(), ...(asksWhere ? { stop } : {}) })) close();
      }}
    >
      <label className="flex flex-col gap-1">
        <span className={LABEL}>{words.child}</span>
        <input value={child} onChange={(e) => setChild(e.target.value)} maxLength={REASON_MAX} autoComplete="off" className={BOX} />
        <span className={NOTE}>{words.childNote}</span>
      </label>
      {asksWhere ? (
        <label className="flex flex-col gap-1">
          <span className={LABEL}>{words.stop}</span>
          <select value={stop} onChange={(e) => setStop(e.target.value)} className={BOX}>
            <option value="">{words.whichStop}</option>
            {route.stops.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      <div className="grid grid-cols-2 gap-2">
        <button type="submit" disabled={!ready} className={FILLED}>
          {words.onBoard}
        </button>
        <button type="button" onClick={close} className={OUTLINED}>
          {words.cancel}
        </button>
      </div>
    </form>
  );
}
