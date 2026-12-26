"use client";

/**
 * The list before Save on a member of staff's last day (L7b of
 * docs/leaving-plan.md, Part 4, check 5): while the admin types a last day
 * that differs from the saved one, what would stand on the person after it
 * and where each thing goes, read by the database's own rules for the typed
 * day (previewStaffLeaving()). It only tells; Save moves nothing more than
 * it did before.
 */

import { useEffect, useState } from "react";
import { previewStaffLeaving } from "@/app/actions/leaving-list";
import { LEAVING_LIST_WORDS as w, splitStands, standLine, type StandItem } from "@/lib/school/leaving-stands";
import { todayInIndia } from "../subjects/logic";
import { isIsoDay } from "@/lib/timetable/cover-day";

/** How long typing must pause before the list is read again. */
const PAUSE_MS = 400;

type State = { day: string; items: StandItem[] } | { day: string; error: string } | null;

export default function LeavingPreview({
  school,
  staffId,
  day,
  savedDay,
  kindNote = null,
}: {
  school: string;
  staffId: string;
  day: string;
  savedDay: string | null;
  /** Said beside the list when the kind chosen in the form asks other notice than the saved one, which the list still counts (#1575 review). */
  kindNote?: string | null;
}) {
  const wanted = isIsoDay(day) && day !== savedDay ? day : null;
  const [state, setState] = useState<State>(null);

  useEffect(() => {
    if (!wanted) return;
    let gone = false;
    const timer = setTimeout(() => {
      void previewStaffLeaving(school, { staffId, day: wanted })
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
  }, [school, staffId, wanted]);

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
  // With a typed day more than a week away, what waits on them now has its own line (#988).
  const { after, now } = splitStands(state.items, wanted, todayInIndia());
  return (
    <div aria-live="polite" className="flex max-w-[60rem] flex-col gap-2">
      <p className="text-[15px] font-medium text-text">{w.staffHeading(wanted, state.items.length)}</p>
      {state.items.length > 0 ? <p className="text-[14px] text-muted">{w.beforeSave}</p> : null}
      {state.items.length > 0 && kindNote ? <p className="text-[14px] text-text">{kindNote}</p> : null}
      {after.length > 0 ? <PreviewList items={after} /> : null}
      {now.length > 0 ? (
        <>
          <p className="text-[15px] font-medium text-text">{w.waitingNow}</p>
          <PreviewList items={now} />
        </>
      ) : null}
    </div>
  );
}

function PreviewList({ items }: { items: readonly StandItem[] }) {
  return (
    <ul className="divide-y divide-border rounded-md border border-border bg-sheet">
      {items.map((item, i) => {
        const line = standLine(item);
        return (
          <li key={i} className="px-4 py-2">
            <p className="text-[15px] text-text">{line.what}</p>
            <p className="text-[15px] text-muted">{line.then}</p>
          </li>
        );
      })}
    </ul>
  );
}
