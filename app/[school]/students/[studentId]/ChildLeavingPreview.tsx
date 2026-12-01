"use client";

/**
 * The list before Save on a child's leaving (L7b of docs/leaving-plan.md,
 * Part 4, check 4): while the office types a last day in "Record leaving",
 * what already depends on the child after it, read by the database's own
 * rules for the typed day (previewChildLeaving()): his groups, which end;
 * a test after the day with a mark for him, which would refuse the save;
 * notices waiting on his family, documents being signed for him, meetings
 * the reader set up that invite him by name, and open requests, which go on. It moves nothing.
 */

import { useEffect, useState } from "react";
import { previewChildLeaving } from "@/app/actions/leaving-list";
import { CHILD_STAND_ORDER, childStandLine, LEAVING_LIST_WORDS as w, type ChildStandItem } from "@/lib/school/leaving-stands";
import { isIsoDay } from "@/lib/timetable/cover-day";

/** How long typing must pause before the list is read again. */
const PAUSE_MS = 400;

type State = { day: string; items: ChildStandItem[] } | { day: string; error: string } | null;

export default function ChildLeavingPreview({ school, studentId, first, day }: { school: string; studentId: string; first: string; day: string }) {
  const wanted = isIsoDay(day) ? day : null;
  const [state, setState] = useState<State>(null);

  useEffect(() => {
    if (!wanted) return;
    let gone = false;
    const timer = setTimeout(() => {
      void previewChildLeaving(school, { studentId, day: wanted })
        .catch(() => null)
        .then((r) => {
          if (gone) return;
          setState(r?.ok ? { day: wanted, items: r.items } : { day: wanted, error: r ? r.error : w.tryAgain });
        });
    }, PAUSE_MS);
    return () => {
      gone = true;
      clearTimeout(timer);
    };
  }, [school, studentId, wanted]);

  if (!wanted) return null;
  if (!state || state.day !== wanted) {
    return (
      <p role="status" className="text-[15px] text-muted">
        {w.reading}
      </p>
    );
  }
  if ("error" in state) {
    return (
      <p role="alert" className="text-[15px] text-text">
        {state.error}
      </p>
    );
  }
  const sorted = [...state.items].sort((a, b) => CHILD_STAND_ORDER.indexOf(a.kind) - CHILD_STAND_ORDER.indexOf(b.kind));
  return (
    <div aria-live="polite" className="flex flex-col gap-2">
      <p className="text-[15px] font-medium text-text">{w.childHeading(first, wanted, sorted.length)}</p>
      {sorted.length > 0 ? (
        <>
          <p className="text-[14px] text-muted">{w.beforeSave}</p>
          <ul className="divide-y divide-border rounded-md border border-border bg-sheet">
            {sorted.map((item, i) => {
              const line = childStandLine(item);
              return (
                <li key={i} className="px-4 py-2">
                  <p className="text-[15px] text-text">{line.what}</p>
                  <p className="text-[15px] text-muted">{line.then}</p>
                </li>
              );
            })}
          </ul>
        </>
      ) : null}
    </div>
  );
}
