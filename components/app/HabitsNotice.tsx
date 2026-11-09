"use client";

/**
 * The one-time notice (habits, capability 4; docs/habits.md, "The one-time
 * notice": the first time Rahat changes something for a person, it says so
 * once, with a link to their page): one line at the top of the person's landing page once Rahat has
 * changed something for them, with "See what changed" (How Rahat arranges
 * your screens) and "OK". Either press keeps it from showing again, as the
 * person's own remembered choice (lib/habits/choices.ts, CONTROLS.habitsNotice).
 */

import Link from "next/link";
import { useState } from "react";
import { HABITS_PAGE_COPY } from "@/lib/habits/arrangement";
import { CONTROLS } from "@/lib/habits/choices";
import { sendChoice } from "@/lib/habits/remember";

export default function HabitsNotice({ slug, schoolId, className = "" }: { slug: string; schoolId: string; className?: string }) {
  const [seen, setSeen] = useState(false);
  if (seen) return null;
  const done = () => {
    sendChoice(schoolId, CONTROLS.habitsNotice, true);
    setSeen(true);
  };
  const copy = HABITS_PAGE_COPY.notice;
  return (
    <div role="status" className={`flex flex-wrap items-center gap-x-4 gap-y-2 rounded-md border border-border bg-surface px-4 py-3 ${className}`}>
      <p className="min-w-0 flex-1 text-text text-[16px] leading-[1.5]">{copy.text}</p>
      <Link
        href={`/${slug}/me/habits`}
        onClick={done}
        className="inline-flex min-h-[44px] items-center text-[15px] font-medium text-primary underline decoration-primary/40 underline-offset-4 hover:decoration-primary"
      >
        {copy.open}
      </Link>
      <button
        type="button"
        onClick={done}
        className="min-h-[44px] px-2 text-muted text-[15px] hover:text-text underline-offset-4 hover:underline rounded-md focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2"
      >
        {copy.ok}
      </button>
    </div>
  );
}
