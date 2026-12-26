/**
 * Which bus takes a child to school and home, today and as planned: the stop,
 * the time, and each change still to come with its days (docs/transport.md).
 * One drawing for Mr Khan's (Transport in-charge) page, the family's and the
 * staff's child page, so all of them read the same words.
 */

import { clockInWords } from "@/lib/timetable/times";
import { TRIPS } from "@/lib/transport/form";
import type { ChildRide, ChildRides as Rides } from "@/lib/transport/riders";
import { TRANSPORT_WORDS as words } from "@/lib/transport/words";

const said = (ride: ChildRide | null) => (ride ? words.childRide(ride.bus, ride.stop, clockInWords(ride.at)) : words.noStopNow);

export default function ChildRides({ rides }: { rides: Rides }) {
  return (
    <dl className="grid gap-6 md:grid-cols-2">
      {TRIPS.map((trip) => (
        <div key={trip} className="min-w-0 rounded-xl border border-border bg-surface p-5">
          <dt className="text-[15px] text-muted">{words.way[trip]}</dt>
          <dd className={`mt-1 break-words text-[22px] font-semibold ${rides[trip].now.value ? "text-text" : "text-muted"}`}>{said(rides[trip].now.value)}</dd>
          {rides[trip].next.map((span) => (
            <dd key={span.from} className="mt-1 text-[16px] text-text">
              {words.planned(said(span.value), span.from, span.to)}
            </dd>
          ))}
        </div>
      ))}
    </dl>
  );
}
