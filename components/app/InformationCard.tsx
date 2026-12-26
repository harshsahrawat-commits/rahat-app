/**
 * One item of "For your information", drawn the same way wherever it appears:
 * on the home page, and in the bell's list under what is waiting
 * (lib/waiting/information.ts; the owner, 26 and 27 October 2026). It says
 * what it is and the second line when there is one, with a "New" tag when it
 * arrived since the person's previous visit and a "From Rahat" tag when it is
 * Rahat's own work (a scheduled task's answer, step 16b), the way to see
 * more, and Clear.
 * It is quieter than a waiting item: no date in wine, no filled button,
 * because it asks nothing of the person (docs/product-look.md).
 *
 * No hooks of its own, so the home page draws it on the server and the
 * bell's panel in the browser. Clear is its own small client part, handed in
 * by the side drawing it: the staff side's server action (./ClearButton.tsx)
 * or the parent side's endpoint (app/parent/ListClearButton.tsx).
 */

import { Fragment } from "react";
import Link from "next/link";
import { INFO_COPY, arrivedOn, keepHyphenatedWhole, type InfoItem } from "@/lib/waiting/information";
import { BELL_COPY } from "@/lib/waiting/items";

/** A line whose hyphenated words never break at the hyphen: "mid-session", "4-A". */
function Line({ text }: { text: string }) {
  return keepHyphenatedWhole(text).map((part, i) =>
    part.whole ? (
      <span key={i} className="whitespace-nowrap">
        {part.text}
      </span>
    ) : (
      <Fragment key={i}>{part.text}</Fragment>
    ),
  );
}

function NewTag() {
  return (
    <span className="inline-flex items-center rounded-[6px] border border-primary px-2 text-[15px] font-semibold leading-[1.5] text-primary">
      {INFO_COPY.newTag}
    </span>
  );
}

/** The "From Rahat" tag, drawn as "Waiting for you" draws it (./WaitingCard.tsx). */
function FromRahatTag() {
  return (
    <span className="inline-flex items-center rounded-[6px] border border-primary px-2 text-[15px] font-semibold leading-[1.5] text-primary">
      {BELL_COPY.fromRahat}
    </span>
  );
}

/** The card on the home page: what, the second line, its link and Clear, and `below` across the card when the side hands one in. */
export default function InformationCard({
  item,
  isNew = false,
  showDay = false,
  clear,
  below,
}: {
  item: InfoItem;
  /** The "New" tag, for staff; a parent's item never has it. */
  isNew?: boolean;
  /** The day the item arrived, in place of "New" (a parent's; Rahat records no parent's visits). */
  showDay?: boolean;
  clear: React.ReactNode;
  below?: React.ReactNode;
}) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-5 py-4">
      <div className="min-w-0">
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
          {isNew ? <NewTag /> : null}
          {item.fromRahat ? <FromRahatTag /> : null}
          <span className="font-medium text-text text-[18px] leading-[1.4]">
            <Line text={item.what} />
          </span>
        </p>
        {item.detail ? (
          <p className="mt-1 text-muted text-[15px] leading-[1.5]">
            <Line text={item.detail} />
          </p>
        ) : null}
        {item.lines?.map((line) => (
          <p key={line} className="mt-1 text-muted text-[15px] leading-[1.5]">
            <Line text={line} />
          </p>
        ))}
        {showDay ? <p className="mt-1 text-muted text-[15px] leading-[1.5]">{arrivedOn(item.arrivedAt)}</p> : null}
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <Link
          href={item.href}
          aria-label={`${item.action}: ${item.what}`}
          className="inline-flex min-h-[44px] items-center justify-center rounded-md border border-edge bg-bg px-5 text-[15px] font-medium text-text transition-colors duration-150 hover:bg-text/[0.06] active:bg-text/[0.12] focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2"
        >
          {item.action}
        </Link>
        {clear}
      </div>
      {below ? <div className="basis-full min-w-0">{below}</div> : null}
    </li>
  );
}

/** The same item in the bell's list: the row opens it, and Clear sits beside it. */
export function InformationRow({
  item,
  isNew = false,
  showDay = false,
  clear,
  onOpen,
}: {
  item: InfoItem;
  isNew?: boolean;
  showDay?: boolean;
  clear: React.ReactNode;
  onOpen?: () => void;
}) {
  return (
    <li className="flex items-start gap-1">
      <Link
        href={item.href}
        onClick={onOpen}
        className="block min-w-0 flex-1 rounded-lg px-3 py-2.5 transition-colors duration-150 hover:bg-text/[0.06] active:bg-text/[0.12] focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2"
      >
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          {isNew ? <NewTag /> : null}
          {item.fromRahat ? <FromRahatTag /> : null}
          <span className="font-medium text-text text-[16px] leading-[1.4]">
            <Line text={item.what} />
          </span>
        </span>
        {item.detail ? (
          <span className="block text-muted text-[15px] leading-[1.5]">
            <Line text={item.detail} />
          </span>
        ) : null}
        {item.lines?.map((line) => (
          <span key={line} className="block text-muted text-[15px] leading-[1.5]">
            <Line text={line} />
          </span>
        ))}
        {showDay ? <span className="block text-muted text-[15px] leading-[1.5]">{arrivedOn(item.arrivedAt)}</span> : null}
      </Link>
      {clear}
    </li>
  );
}
