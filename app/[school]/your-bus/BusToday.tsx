"use client";

/**
 * The marshal's page of today's bus, and the driver's view of the same
 * (docs/transport.md, "The marshal's page"): the two journeys, one shown at a
 * time, with what the phone knows of the signal above them. Everything here
 * works at a stop with no signal, because the list and the taps are on the
 * phone (use-bus-day.ts); the way to school or home is a button and not a
 * link for the same reason, and because a link to the same page can stay
 * stuck on the way before on Next.js 15.5 (#252).
 */

import { useState } from "react";
import { clockInIndia } from "@/lib/timetable/times";
import { routesOf, safetyOf, tripAt, type BusDay } from "@/lib/transport/bus-day";
import { BUS_TAP_WORDS as words, refusedWhy, tapInWords, timeOf } from "@/lib/transport/bus-tap-words";
import { TRIPS, type CrewJob, type Trip } from "@/lib/transport/form";
import { YOUR_BUS_WORDS } from "@/lib/transport/your-bus-words";
import type { Hand } from "./ChildRow";
import { choice, OUTLINED } from "./look";
import OneRoute from "./OneRoute";
import { useBusDay, type OnTheBus } from "./use-bus-day";

export default function BusToday({ first, school, user, job }: { first: BusDay; school: { id: string; slug: string }; user: string; job: CrewJob }) {
  const bus = useBusDay(first, school.id, user);
  // By Rahat's own clock, so the page and the phone begin with the same journey.
  const opensOn = tripAt(bus.day, clockInIndia(new Date(bus.day.readAt)));
  // A tap holds until the page itself moves on, from the morning's journey to the way home.
  const [tapped, setTapped] = useState<{ trip: Trip; while: Trip } | null>(null);
  const shown = tapped?.while === opensOn ? tapped.trip : opensOn;
  const routes = routesOf(bus.day, shown);
  const hand = job === "marshal" ? marshalsHand(bus) : undefined;
  return (
    <>
      <Signal bus={bus} signInAddress={signInFor(school.slug)} />
      <div role="group" aria-label={YOUR_BUS_WORDS.title} className="mt-6 grid grid-cols-2 gap-2 sm:max-w-[32rem]">
        {TRIPS.map((way) => (
          <button key={way} type="button" aria-pressed={way === shown} onClick={() => setTapped({ trip: way, while: opensOn })} className={choice(way === shown)}>
            {YOUR_BUS_WORDS.way[way]}
          </button>
        ))}
      </div>
      {routes.length === 0 ? <p className="mt-6 text-[18px] text-muted">{YOUR_BUS_WORDS.noStops[shown]}</p> : null}
      {routes.map((route) => (
        <OneRoute key={`${route.id} ${shown}`} route={route} hand={hand} />
      ))}
    </>
  );
}

/** What the marshal can tap, and read under a child's name; neither on the list of a day gone by. */
export const marshalsHand = (bus: OnTheBus): Hand => ({
  tap: bus.over ? undefined : bus.tap,
  signal: bus.signal === "ok",
  safetyOf: (rider) => (bus.over ? null : safetyOf(bus.day, rider)),
});

/**
 * For somebody on no bus today whose last taps are still on the phone: a
 * teacher who was the marshal yesterday and had no signal at the last stops.
 * They go as soon as this page is open, and nothing shows once they have.
 */
export function EarlierTaps({ day, school, user }: { day: string; school: { id: string; slug: string }; user: string }) {
  const [nothing] = useState<BusDay>({ day, readAt: 0, stops: [], journeys: [], riders: [], safety: [] });
  const bus = useBusDay(nothing, school.id, user, false);
  return bus.waiting + bus.refused.length > 0 ? <Signal bus={{ ...bus, over: false }} signInAddress={signInFor(school.slug)} /> : null;
}

const signInFor = (slug: string) => `/sign-in?next=${encodeURIComponent(`/${slug}/your-bus`)}`;

/** What has not reached Rahat, and what Rahat refused. Nothing at all while everything goes through. */
function Signal({ bus, signInAddress }: { bus: OnTheBus; signInAddress: string }) {
  const { day, waiting, refused, signal, over } = bus;
  return (
    <div aria-live="polite" className="mt-4 flex flex-col gap-3 empty:mt-0">
      {over ? <p className="rounded-md border border-error px-4 py-3 text-[16px] text-error">{words.dayOver}</p> : null}
      {signal === "none" ? (
        <p className="rounded-md border border-error px-4 py-3 text-[16px] text-error">
          {words.noSignal} {waiting > 0 ? words.waiting(waiting) : words.listFrom(timeOf(day.readAt))}
        </p>
      ) : null}
      {signal === "signed_out" ? (
        <div className="rounded-md border border-error px-4 py-3 text-[16px] text-error">
          <p>
            {words.signedOut} {waiting > 0 ? words.kept(waiting) : null}
          </p>
          <a href={signInAddress} className={`${OUTLINED} mt-2`}>
            {words.signIn}
          </a>
        </div>
      ) : null}
      {refused.length > 0 ? (
        <div className="rounded-md border border-error px-4 py-3 text-[16px]">
          <p className="font-medium text-error">{words.refusedTitle(refused.length)}</p>
          <ul className="mt-1">
            {refused.map(({ tap, answer }) => (
              <li key={tap.id} className="break-words py-1 text-text">
                {words.refused(tap.who ? (day.riders.find((r) => r.id === tap.who)?.name ?? words.aChild) : (tap.note ?? null), tapInWords(tap.what), refusedWhy(answer))}
              </li>
            ))}
          </ul>
          <button type="button" onClick={() => bus.readRefused(refused.map((r) => r.tap.id))} className={`${OUTLINED} mt-2`}>
            {words.ok}
          </button>
        </div>
      ) : null}
    </div>
  );
}
