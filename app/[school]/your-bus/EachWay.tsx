"use client";

/**
 * The two ways of Your bus, to school and home, one shown at a time. Both are
 * already on the phone, so the tap asks Rahat for nothing: it works at a stop
 * with no signal, and it cannot stay stuck on the way before, as a link to the
 * same page can on Next.js 15.5 (#252).
 */

import { useState, type ReactNode } from "react";
import { TRIPS, type Trip } from "@/lib/transport/form";
import { YOUR_BUS_WORDS as words } from "@/lib/transport/your-bus-words";

export default function EachWay({ opensOn, ways }: { /** The journey this time of day is for. */ opensOn: Trip; ways: Record<Trip, ReactNode> }) {
  // A tap holds until the page itself moves on, from the morning's journey to the way home.
  const [tapped, setTapped] = useState<{ trip: Trip; while: Trip } | null>(null);
  const shown = tapped?.while === opensOn ? tapped.trip : opensOn;
  return (
    <>
      <div role="group" aria-label={words.title} className="mt-6 grid grid-cols-2 gap-2 sm:max-w-[32rem]">
        {TRIPS.map((way) => (
          <button
            key={way}
            type="button"
            aria-pressed={way === shown}
            onClick={() => setTapped({ trip: way, while: opensOn })}
            className={`min-h-[52px] rounded-md border px-4 text-[18px] font-medium ${way === shown ? "border-primary bg-primary text-on-primary" : "border-edge bg-bg text-text hover:border-muted"}`}
          >
            {words.way[way]}
          </button>
        ))}
      </div>
      {ways[shown]}
    </>
  );
}
