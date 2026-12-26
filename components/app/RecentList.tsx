"use client";

/**
 * A "Recent" block (habits, capability 4, docs/habits.md, "Recent"): the
 * records of one kind the person opened last, newest first, above the long
 * list they came from, which keeps the school's order. Plain recency; it
 * guesses nothing, so it shows from the first day. The heading "Recent" is the
 * whole explanation (the plan's wording).
 *
 * Each item opens its record with a plain link, as the long pages around it do
 * (#252), and has "Remove": the item goes at once, and stays out until the
 * person opens it again (app/api/habits/recent). The removal is best effort:
 * if it fails, the item is simply back on the next visit.
 *
 * The page reads the items (lib/habits/recent.ts and its own reads), so a
 * record the person can no longer read never reaches this list.
 */

import { useState } from "react";
import type { SubjectKind } from "@/lib/habits/screens";

/** One record; the page writes its words, since a server page can hand a client part only plain values. */
export type RecentItem = {
  id: string;
  href: string;
  title: string;
  detail?: string;
  /** The link's name for a screen reader: "Open Asha Rao's record". */
  label: string;
  /** The Remove button's name for a screen reader: "Remove Asha Rao from Recent". */
  removeLabel: string;
};

type Words = { heading: string; remove: string };

export default function RecentList({
  schoolId,
  kind,
  items,
  words,
  className = "",
}: {
  schoolId: string;
  kind: SubjectKind;
  items: RecentItem[];
  words: Words;
  className?: string;
}) {
  const [removed, setRemoved] = useState<ReadonlySet<string>>(new Set());
  const shown = items.filter((i) => !removed.has(i.id));
  if (shown.length === 0) return null;

  function remove(id: string) {
    setRemoved((prev) => new Set(prev).add(id));
    void fetch("/api/habits/recent", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify({ schoolId, kind, id }),
    }).catch(() => {});
  }

  const headingId = `recent-${kind}`;
  return (
    <section aria-labelledby={headingId} className={className}>
      <h2 id={headingId} className="font-heading font-semibold text-text text-[22px] leading-tight">
        {words.heading}
      </h2>
      <ul className="mt-3 grid gap-2 lg:grid-cols-2 2xl:grid-cols-3">
        {shown.map((item) => (
          <li key={item.id} className="flex items-stretch bg-bg border border-border rounded-md min-w-0">
            <a
              href={item.href}
              aria-label={item.label}
              className="flex flex-1 flex-col justify-center min-h-[56px] min-w-0 px-4 py-3 rounded-md focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-[-2px]"
            >
              <span className="text-text text-[18px] truncate hover:underline underline-offset-4 decoration-muted">
                {item.title}
              </span>
              {item.detail ? <span className="text-muted text-[15px] tabular-nums truncate">{item.detail}</span> : null}
            </a>
            {/* delete-confirm-allow: only takes it out of Recent; what it opens stays. */}
            <button
              type="button"
              onClick={() => remove(item.id)}
              aria-label={item.removeLabel}
              className="shrink-0 min-h-[44px] min-w-[44px] px-3 text-muted text-[15px] hover:text-text underline-offset-4 hover:underline rounded-md focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-[-2px]"
            >
              {words.remove}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
