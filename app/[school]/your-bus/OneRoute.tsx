"use client";

/**
 * One route of the bus on one journey, as far as the journey has come
 * (docs/transport.md, "The marshal's page"). Before Start, once the bus is
 * empty, and on the driver's phone all along, it is the stops with their
 * children, to read. In the marshal's hand it is the next thing to tap: the
 * children by name while they get on at the school, then stop by stop.
 */

import { useState } from "react";
import { clockInWords } from "@/lib/timetable/times";
import { hasNoTap, holdsUp, isOnBoard, type Rider, type RouteToday } from "@/lib/transport/bus-day";
import { BUS_TAP_WORDS as words, namesOf, timeOf } from "@/lib/transport/bus-tap-words";
import { YOUR_BUS_WORDS } from "@/lib/transport/your-bus-words";
import ChildRow, { type Hand } from "./ChildRow";
import { CARD, choice, FILLED, NOTE, TITLE } from "./look";
import NotListed from "./NotListed";

export default function OneRoute({ route, hand }: { route: RouteToday; hand?: Hand }) {
  const { journey, phase, byName } = route;
  const tap = hand?.tap;
  const line = { route: route.id, trip: route.trip };
  const underWay = phase === "boarding" || phase === "on_way";
  return (
    <section aria-labelledby={`route-${route.id}`} className="mt-6">
      <h2 id={`route-${route.id}`} className={TITLE}>
        {route.name}
      </h2>
      <p className={NOTE}>{YOUR_BUS_WORDS.counts(route.stops.length, YOUR_BUS_WORDS.children(byName.filter((r) => r.whyNot === null && !r.notListed).length))}</p>
      {journey ? (
        <p className="text-[16px] text-text">
          {[words.started(timeOf(journey.startedAt)), ...(journey.leftAt ? [words.leftAt(timeOf(journey.leftAt))] : []), ...(journey.finishedAt ? [words.finished(timeOf(journey.finishedAt))] : [])].join(", ")}
        </p>
      ) : null}
      {underWay ? (
        <p role="status" className="mt-1 text-[18px] font-medium text-text">
          {words.counts(byName.filter(isOnBoard).length, byName.filter(hasNoTap).length, byName.filter((r) => r.state === "not_here").length)}
        </p>
      ) : null}

      {tap && phase === "waiting" ? <Big label={words.start} note={words.startNote[route.trip]} onPress={() => tap({ ...line, what: "start" })} /> : null}
      {tap && phase === "boarding" ? <Gate route={route} hand={hand} /> : <Stops route={route} hand={hand} />}
      {tap && phase === "on_way" && route.trip === "to_school" ? <Arrived route={route} hand={hand} /> : null}
      {tap && underWay ? <NotListed route={route} tap={tap} /> : null}
      {tap && phase === "boarding" ? <Big label={words.left} note={words.leftNote} waitsFor={waitsFor(byName, "left")} onPress={() => tap({ ...line, what: "left" })} /> : null}
      {tap && phase === "on_way" ? <Big label={words.empty} note={words.emptyNote} waitsFor={waitsFor(byName, "empty")} onPress={() => tap({ ...line, what: "empty" })} /> : null}
    </section>
  );
}

/** Whom the next step still waits for, as the line under its button; null when nothing is in its way. */
function waitsFor(riders: readonly Rider[], what: "left" | "empty"): string | null {
  const holding = holdsUp(riders, what);
  return holding.length === 0 ? null : words.waitsFor[what](namesOf(holding.map((r) => r.name)));
}

/** A step of the whole journey, with what it means under it. */
function Big({ label, note, waitsFor = null, onPress }: { label: string; note: string; waitsFor?: string | null; onPress: () => void }) {
  return (
    <div className="mt-4">
      <button type="button" disabled={waitsFor !== null} onClick={onPress} className={`${FILLED} w-full sm:w-80`}>
        {label}
      </button>
      <p className={`mt-1 ${NOTE}`}>{waitsFor ?? note}</p>
    </div>
  );
}

/** The stops in the order the bus reaches them, each with its children; whoever has no stop of this route comes last. */
function Stops({ route, hand }: { route: RouteToday; hand?: Hand }) {
  return (
    <ol className="mt-3 grid items-start gap-3 lg:grid-cols-2">
      {route.stops.map((stop) => (
        <li key={stop.id} className={CARD}>
          <p className="text-[22px] font-semibold text-text">{clockInWords(stop.at)}</p>
          <h3 className="break-words text-[18px] font-medium text-text">{stop.name}</h3>
          {stop.riders.length === 0 ? <p className={`mt-2 ${NOTE}`}>{YOUR_BUS_WORDS.nobodyHere}</p> : <Rows of={stop.riders} route={route} place="stop" hand={hand} />}
        </li>
      ))}
      {route.others.length > 0 ? (
        <li className={CARD}>
          <h3 className="text-[18px] font-medium text-text">{words.others}</h3>
          <Rows of={route.others} route={route} place="stop" hand={hand} />
        </li>
      ) : null}
    </ol>
  );
}

function Rows({ of, route, place, hand }: { of: readonly Rider[]; route: RouteToday; place: "stop" | "gate" | "school"; hand?: Hand }) {
  return (
    <ul className="mt-2 divide-y divide-border">
      {of.map((rider) => (
        <ChildRow key={rider.id} rider={rider} route={route} place={place} hand={hand} />
      ))}
    </ul>
  );
}

/** At the school gate the children come in no order, so they stand by name. */
function Gate({ route, hand }: { route: RouteToday; hand: Hand }) {
  // Who had no tap when To come was pressed. A child tapped since stays in
  // place, so that the next name never slides under her finger.
  const [only, setOnly] = useState<ReadonlySet<string> | null>(null);
  const toCome = route.byName.filter(hasNoTap);
  const shown = only ? route.byName.filter((r) => only.has(r.id)) : route.byName;
  return (
    <>
      <div role="group" aria-label={words.atSchool} className="mt-4 grid grid-cols-2 gap-2 sm:max-w-[32rem]">
        <button type="button" aria-pressed={only === null} onClick={() => setOnly(null)} className={choice(only === null)}>
          {words.everyone}
        </button>
        <button type="button" aria-pressed={only !== null} onClick={() => setOnly(new Set(toCome.map((r) => r.id)))} className={choice(only !== null)}>
          {words.toCome(toCome.length)}
        </button>
      </div>
      <p className={`mt-2 ${NOTE}`}>{words.notHereNote}</p>
      <div className={`mt-3 ${CARD}`}>{shown.length === 0 ? <p className={NOTE}>{words.toComeDone}</p> : <Rows of={shown} route={route} place="gate" hand={hand} />}</div>
    </>
  );
}

/** The morning's last step: the children on board get off at the school, all in one tap or one by one. */
function Arrived({ route, hand }: { route: RouteToday; hand: Hand }) {
  const onBoard = route.byName.filter(isOnBoard);
  // Who was on board when Each child was opened: as at the gate, a child tapped since stays in place.
  const [oneByOne, setOneByOne] = useState<ReadonlySet<string> | null>(null);
  const shown = oneByOne ? route.byName.filter((r) => oneByOne.has(r.id) || isOnBoard(r)) : onBoard;
  return (
    <section aria-labelledby={`school-${route.id}`} className={`mt-3 ${CARD}`}>
      <h3 id={`school-${route.id}`} className="text-[18px] font-medium text-text">
        {words.atSchool}
      </h3>
      {onBoard.length === 0 ? (
        <p className={`mt-1 ${NOTE}`}>{words.nobodyOnBoard}</p>
      ) : (
        <>
          <button type="button" onClick={() => hand.tap?.(...onBoard.map((r) => ({ route: r.route, trip: r.trip, what: "off" as const, who: r.id })))} className={`${FILLED} mt-3 w-full sm:w-80`}>
            {words.allOff}
          </button>
          <p className={`mt-1 ${NOTE}`}>{words.allOffNote(onBoard.length)}</p>
        </>
      )}
      {shown.length > 0 ? (
        <details className="mt-2" onToggle={(e) => setOneByOne(e.currentTarget.open ? new Set(onBoard.map((r) => r.id)) : null)}>
          <summary className="min-h-[44px] cursor-pointer py-2 text-[18px] text-primary">{words.oneByOne}</summary>
          <Rows of={shown} route={route} place="school" hand={hand} />
        </details>
      ) : null}
    </section>
  );
}
