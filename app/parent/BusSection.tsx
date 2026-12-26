"use client";

import { useEffect, useState } from "react";
import ChildRides from "@/components/transport/ChildRides";
import type { ChildRides as Rides } from "@/lib/transport/riders";
import { TRANSPORT_WORDS } from "@/lib/transport/words";
import { fetchBus } from "./parent-api";
import type { Loaded } from "./parent-view";

/**
 * A child's bus on their page (docs/transport.md, part 3): the bus, the stop
 * and the time to school and home, today and as planned.
 *
 * Nothing is drawn while it loads or when there is nothing to show, not even
 * the heading: most schools do not use transport in Rahat, and a family there
 * sees it nowhere (check 10). "See bus" on the news of a change names this
 * part, and the page brings the parent to it when it arrives, unless they have
 * moved on by then (ScrollToHash, in ChildDashboard.tsx).
 */
export default function BusSection({ studentId }: { studentId: string }) {
  const [result, setResult] = useState<Loaded<Rides | null> | null>(null);

  useEffect(() => {
    let live = true;
    setResult(null);
    void fetchBus(studentId).then((next) => {
      if (live) setResult(next);
    });
    return () => {
      live = false;
    };
  }, [studentId]);

  if (result === null || (result.ok && result.value === null)) return null;
  return (
    <section id="bus" aria-labelledby="bus-heading" className="scroll-mt-6">
      <h2 id="bus-heading" className="font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight">
        {TRANSPORT_WORDS.childBus}
      </h2>
      <div className="mt-5">
        {/* A failed read: the endpoint's own words, unrewritten. */}
        {result.ok ? result.value && <ChildRides rides={result.value} /> : <p className="text-muted text-[18px] leading-[1.6]">{result.error}</p>}
      </div>
    </section>
  );
}
