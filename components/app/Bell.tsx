"use client";

/**
 * The bell at the top of the side menu, beside the Rahat name (the owner, 26
 * October 2026; docs/product-look.md, "The side menu"). Its count is what in
 * "Waiting for you" has reached its start-by day, the same list the home page
 * shows (lib/waiting/items.ts): today plus the next two days, an undated item
 * a person sent from the day it arrived, and anything urgent.
 *
 * Pressing it opens a panel beside the menu with those items, each of which
 * opens where it is done (a person's own promise carries "Done" beside it,
 * ./PromiseDoneButton.tsx, and a reminder whose time has come "In 1 hour"
 * and "Done", ./ReminderButtons.tsx), the number of the rest not due yet, then "For your
 * information" (lib/waiting/information.ts), which never adds to the count,
 * with its "New" tags and Clear, Clear all beside each heading
 * (lib/waiting/clear-all.ts), and the way to the home page, where the
 * whole list is. A disclosure, as Sign out's panel is
 * (components/app/SignOutButton.tsx): Escape closes it and puts the focus back
 * on the bell, and a press outside it closes it too.
 *
 * A list that could not be read shows "Couldn't load", never a bell with
 * nothing in it: a teacher must not be told nothing waits, or nothing is new,
 * when Rahat does not know.
 *
 * The same bell is on the parent side (app/parent/ParentSideMenu.tsx), which
 * hands in its own Clear (`clearFor`) and Clear all (`clearAllFor`), because a
 * parent clears through the parent endpoints, and shows the day each item arrived in place
 * of a "New" tag (`showDay`), because Rahat records nothing about when a
 * parent looks at things (audit F-076).
 */

import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { Bell as BellIcon } from "lucide-react";
import { BELL_COPY, bellCount, inBell, type WaitingItem } from "@/lib/waiting/items";
import { clearedByAll, newsClearedByAll } from "@/lib/waiting/clear-all";
import { INFO_COPY, isNewTo, type InfoItem } from "@/lib/waiting/information";
import { WaitingRow } from "./WaitingCard";
import { InformationRow } from "./InformationCard";
import ClearAllButton from "./ClearAllButton";
import ClearButton from "./ClearButton";
import PromiseDoneButton from "./PromiseDoneButton";
import ReminderButtons from "./ReminderButtons";
import RecheckButtons from "./RecheckButtons";
import DatedRecheckButtons from "./DatedRecheckButtons";
import QuietLine from "./QuietLine";

export type BellList = { today: string; items: WaitingItem[] };
export type BellInformation = { newSince: string | null; items: InfoItem[] };

export default function Bell({
  list,
  information,
  home,
  school,
  clearFor,
  clearAllFor,
  showDay,
}: {
  /** What waits for the person, in its order; null when it could not be read. */
  list: BellList | null;
  /** "For your information", the newest first; null when it could not be read. */
  information: BellInformation | null;
  /** The person's home page, where the whole list is. */
  home: string;
  /** The school in the address, for the staff side's Clear. */
  school?: string;
  /** The parent side's Clear on an item. */
  clearFor?: (item: WaitingItem | InfoItem) => React.ReactNode;
  /** The parent side's Clear all for the items under a heading. */
  clearAllFor?: (items: readonly (WaitingItem | InfoItem)[], heading: string) => React.ReactNode;
  /** Show the day each item arrived and never a "New" tag: the parent side, where no visit is recorded. */
  showDay?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const headingId = `${panelId}-heading`;

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key !== "Escape") return;
      setOpen(false);
      triggerRef.current?.focus();
    }
    function onPointer(e: PointerEvent) {
      if (!wrapperRef.current?.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
    };
  }, [open]);

  const clear = (item: WaitingItem | InfoItem) =>
    clearFor ? (
      clearFor(item)
    ) : school && "promise" in item && item.promise ? (
      <PromiseDoneButton school={school} entryId={item.promise} what={item.what} byRahat={item.promiseByRahat} look="quiet" />
    ) : school && "reminder" in item && item.reminder ? (
      <ReminderButtons school={school} reminderId={item.reminder} what={item.what} look="quiet" />
    ) : school && "recheck" in item && item.recheck ? (
      <RecheckButtons school={school} card={item.recheck.card} step={item.recheck.step} what={item.what} look="quiet" />
    ) : school && "datedRecheck" in item && item.datedRecheck ? (
      <DatedRecheckButtons school={school} card={item.datedRecheck} what={item.what} href={item.href} look="quiet" />
    ) : school ? (
      <ClearButton school={school} itemKey={item.key} what={item.what} label={"clears" in item && item.clears ? item.action : undefined} />
    ) : null;

  const clearAll = (items: readonly (WaitingItem | InfoItem)[], heading: string) =>
    clearAllFor ? clearAllFor(items, heading) : school ? <ClearAllButton school={school} keys={items.map((i) => i.key)} heading={heading} /> : null;

  const count = list ? bellCount(list.items, list.today) : 0;
  const due = list ? list.items.filter((i) => inBell(i, list.today)) : [];
  const later = list ? list.items.length - due.length : 0;

  return (
    <div ref={wrapperRef}>
      <button
        ref={triggerRef}
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={list ? BELL_COPY.label(count) : BELL_COPY.labelFailed}
        onClick={() => setOpen(!open)}
        className="relative inline-flex size-11 shrink-0 items-center justify-center rounded-lg text-muted transition-colors duration-150 hover:bg-text/[0.06] hover:text-text active:bg-text/[0.12] aria-expanded:bg-text/[0.06] aria-expanded:text-text cursor-pointer"
      >
        <BellIcon aria-hidden="true" size={22} strokeWidth={2} />
        {count > 0 ? (
          <span
            aria-hidden="true"
            className="absolute right-0.5 top-0.5 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1 text-[12px] font-semibold leading-none text-on-primary tabular-nums"
          >
            {count > 99 ? "99+" : count}
          </span>
        ) : null}
      </button>

      {/* Beside the menu, level with its top, so it covers the page rather
          than the menu, 16px clear of the menu's edge: the menu's top row,
          which positions it, stops 14px short of the edge, then its 1px line
          (as Sign out's panel does). */}
      <div
        id={panelId}
        role="region"
        aria-labelledby={headingId}
        hidden={!open}
        className="absolute left-full top-0 z-50 ml-[31px] flex max-h-[calc(100dvh-36px)] w-[min(26rem,calc(100vw-2rem))] flex-col rounded-md border border-edge bg-bg shadow-[0_12px_32px_rgba(42,21,24,0.14)]"
      >
        <div className="flex min-h-[44px] items-center justify-between gap-3 pl-5 pr-2 pt-2">
          <h2 id={headingId} className="font-heading font-semibold text-text text-[18px]">
            {BELL_COPY.heading}
          </h2>
          {clearAll(clearedByAll(due), BELL_COPY.heading)}
        </div>
        <div className="min-h-0 overflow-y-auto px-2">
          {!list ? (
            <p className="px-3 pb-3 text-text text-[15px] leading-[1.5]">{BELL_COPY.failed}</p>
          ) : due.length > 0 ? (
            <ul className="flex flex-col gap-0.5 pb-2">
              {due.map((item) => (
                <WaitingRow key={item.key} item={item} today={list.today} onOpen={() => setOpen(false)} clear={clear(item)} />
              ))}
            </ul>
          ) : (
            <QuietLine short={BELL_COPY.quiet} sentence={BELL_COPY.none} className="px-3 pb-3 text-[15px] leading-[1.5]" />
          )}
          {later > 0 ? <p className="px-3 pb-3 text-muted text-[15px] leading-[1.5]">{BELL_COPY.later(later)}</p> : null}
          <div className="border-t border-border pt-2">
            <div className="flex min-h-[44px] items-center justify-between gap-3 pl-3">
              <h2 className="font-heading font-semibold text-text text-[18px]">{INFO_COPY.heading}</h2>
              {information ? clearAll(newsClearedByAll(information.items), INFO_COPY.heading) : null}
            </div>
            {!information ? (
              <p className="px-3 pb-3 text-text text-[15px] leading-[1.5]">{INFO_COPY.failed}</p>
            ) : information.items.length > 0 ? (
              <ul className="flex flex-col gap-0.5 pb-2">
                {information.items.map((item) => (
                  <InformationRow
                    key={item.key}
                    item={item}
                    isNew={showDay ? false : isNewTo(item, information.newSince)}
                    showDay={showDay}
                    clear={clear(item)}
                    onOpen={() => setOpen(false)}
                  />
                ))}
              </ul>
            ) : (
              <QuietLine short={INFO_COPY.quiet} sentence={INFO_COPY.none} className="px-3 pb-3 text-[15px] leading-[1.5]" />
            )}
          </div>
        </div>
        <div className="border-t border-border px-5 py-3">
          <Link
            href={home}
            onClick={() => setOpen(false)}
            className="inline-flex min-h-[44px] items-center text-[15px] font-medium text-primary underline decoration-primary/40 underline-offset-4 hover:decoration-primary"
          >
            {BELL_COPY.home}
          </Link>
        </div>
      </div>
    </div>
  );
}
