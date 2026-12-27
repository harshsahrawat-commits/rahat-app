"use client";

/**
 * One child on the bus's list: who, where they are now, and what the marshal
 * can tap (docs/transport.md, "The marshal's page"). The name opens what she
 * needs in trouble, blood group, allergies and the phones, and the rarer taps.
 * The driver's page shows the first two lines and nothing to tap.
 */

import { useState } from "react";
import { asksStop, canUndo, needsForm, tapsInPlace, usualStop, type ChildTap, type Rider, type RouteToday, type Safety } from "@/lib/transport/bus-day";
import { BUS_TAP_WORDS as words, stateInWords } from "@/lib/transport/bus-tap-words";
import { YOUR_BUS_WORDS } from "@/lib/transport/your-bus-words";
import { FILLED, NOTE, OUTLINED } from "./look";
import TapForm from "./TapForm";
import type { NewTap } from "./use-bus-day";

export type Hand = {
  /** Takes a tap; missing while nothing can be tapped. */
  tap?: (...taps: NewTap[]) => boolean;
  /** Whether Rahat answered the last time it was asked. */
  signal: boolean;
  safetyOf: (rider: Rider) => Safety | null;
};

/** A child stands at their stop, at the school gate before the bus leaves, or at the school when it arrives. */
type Place = "stop" | "gate" | "school";

const MARKED: ReadonlySet<string> = new Set(["not_here", "nobody_came"]);
/** The tap that stands filled beside an outlined one. */
const FIRST: ReadonlySet<ChildTap> = new Set(["on", "off", "handed"]);

export default function ChildRow({ rider, route, place, hand }: { rider: Rider; route: RouteToday; place: Place; hand?: Hand }) {
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<ChildTap | null>(null);
  const { row, under } = hand?.tap ? tapsInPlace(rider, route.phase, place === "stop") : { row: [], under: [] };
  // Another tap, or Rahat's answer, may have settled the child while the form stood open.
  const asked = form !== null && (row.includes(form) || under.some((u) => u.what === form)) ? form : null;
  const whyNot = rider.whyNot === null ? null : (words.whyNot[rider.whyNot] ?? words.whyNot.not_today);
  const stop = place === "gate" ? route.stops.find((s) => s.id === rider.stop) : undefined;

  const close = () => {
    setOpen(false);
    setForm(null);
  };
  const send = (tap: NewTap) => {
    if (hand?.tap?.(tap)) close();
  };
  const press = (what: ChildTap) => {
    if (needsForm(rider, what, route.phase)) {
      setOpen(true);
      setForm(what);
      return;
    }
    const at = usualStop(rider, what, route.phase);
    send({ route: rider.route, trip: rider.trip, what, who: rider.id, ...(at ? { stop: at } : {}) });
  };

  const name = (
    <>
      <span className="min-w-0 break-words font-medium text-text">{rider.name}</span>
      <span className="shrink-0 text-muted">{rider.section}</span>
    </>
  );
  return (
    <li className="py-3">
      {hand ? (
        <button type="button" aria-expanded={open} onClick={() => (open ? close() : setOpen(true))} className="flex min-h-[44px] w-full items-center gap-3 text-left text-[18px]">
          {name}
          <span aria-hidden="true" className={`ml-auto shrink-0 text-primary transition-transform ${open ? "rotate-180" : ""}`}>
            ▾
          </span>
        </button>
      ) : (
        <p className="flex items-baseline justify-between gap-3 text-[18px]">{name}</p>
      )}
      {rider.isNew || whyNot || stop || rider.notSent ? (
        <p className="flex flex-wrap items-center gap-2 text-[16px] text-muted">
          {stop ? <span className="min-w-0 break-words">{stop.name}</span> : null}
          {rider.isNew ? <span className="rounded-full border border-primary px-2 text-[14px] text-primary">{YOUR_BUS_WORDS.joined}</span> : null}
          {whyNot ? <span className="rounded-full border border-edge px-2 text-[14px] text-text">{whyNot}</span> : null}
          {rider.notSent && hand && !hand.signal ? <span className="rounded-full border border-error px-2 text-[14px] text-error">{words.notSent}</span> : null}
        </p>
      ) : null}
      {rider.state ? (
        <div className="flex items-center justify-between gap-3">
          <p className={`min-w-0 break-words text-[16px] ${MARKED.has(rider.state) ? "text-error" : "text-text"}`}>
            {stateInWords(rider.state, rider)}
            {rider.note && !rider.notListed ? <span className="block text-muted">{words.reason(rider.note)}</span> : null}
          </p>
          {hand?.tap && canUndo(rider, route.phase) ? (
            <button
              type="button"
              aria-label={words.undoWhat(rider.name, stateInWords(rider.state, { to: null, at: null, atStop: null }))}
              onClick={() => send({ route: rider.route, trip: rider.trip, what: "undo", who: rider.id, mark: rider.mark! })}
              className="min-h-[44px] shrink-0 px-3 text-[16px] font-medium text-primary"
            >
              {words.undo}
            </button>
          ) : null}
        </div>
      ) : null}
      {row.length > 0 && asked === null ? (
        <div className="mt-2 grid grid-cols-2 gap-2">
          {row.map((what) => (
            <button key={what} type="button" aria-label={words.tapWhat(rider.name, words.tap[what])} onClick={() => press(what)} className={FIRST.has(what) ? FILLED : OUTLINED}>
              {words.tap[what]}
            </button>
          ))}
        </div>
      ) : null}
      {hand && open ? (
        <div className="mt-3 rounded-md border border-border bg-bg p-4">
          {asked ? (
            <>
              <p className="text-[18px] font-medium text-text">{words.tap[asked]}</p>
              <TapForm key={asked} rider={rider} what={asked} route={route} safety={hand.safetyOf(rider)} onTap={send} onCancel={close} />
            </>
          ) : (
            <>
              <InTrouble rider={rider} route={route} hand={hand} />
              {under.length > 0 ? (
                <div className="mt-4 grid grid-cols-2 gap-2">
                  {under.map(({ what, otherStop }) => (
                    <button key={what} type="button" onClick={() => (asksStop(rider, what, route.phase) ? setForm(what) : press(what))} className={OUTLINED}>
                      {otherStop ? words.elsewhere : words.tap[what]}
                    </button>
                  ))}
                </div>
              ) : null}
            </>
          )}
        </div>
      ) : null}
    </li>
  );
}

/** What the marshal needs when a child is unwell or nobody is at the stop. */
function InTrouble({ rider, route, hand }: { rider: Rider; route: RouteToday; hand: Hand }) {
  if (rider.student === null) return <p className={NOTE}>{words.unknownChild}</p>;
  const safety = hand.safetyOf(rider);
  if (!safety) return <p className={NOTE}>{route.phase === "waiting" ? words.whenStarted : route.phase === "finished" ? words.whenFinished : words.whenSignal}</p>;
  return (
    <>
      <dl className="grid grid-cols-2 gap-3 text-[16px]">
        <div className="min-w-0">
          <dt className="text-muted">{words.blood}</dt>
          <dd className="font-medium text-text">{safety.bloodGroup ?? words.noneWritten}</dd>
        </div>
        <div className="min-w-0">
          <dt className="text-muted">{words.allergies}</dt>
          <dd className={`break-words font-medium ${safety.allergies ? "text-error" : "text-text"}`}>{safety.allergies ?? words.noneWritten}</dd>
        </div>
      </dl>
      <p className="mt-3 text-[16px] text-muted">{words.phones}</p>
      {safety.phones.length === 0 ? <p className="text-[16px] text-text">{words.noPhones}</p> : null}
      <ul className="divide-y divide-border">
        {safety.phones.map((p) => (
          <li key={`${p.name} ${p.phone}`} className="flex items-center justify-between gap-3 py-2 text-[18px]">
            <span className="min-w-0 break-words text-text">
              {words.person(p.name, p.relation)}
              <span className="block text-[16px] text-muted">{p.phone}</span>
            </span>
            <a href={`tel:${p.phone.replace(/[^+\d]/g, "")}`} aria-label={words.callWhom(p.name)} className={`${OUTLINED} shrink-0`}>
              {words.call}
            </a>
          </li>
        ))}
      </ul>
    </>
  );
}
