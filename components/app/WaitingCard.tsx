/**
 * One item of "Waiting for you", drawn the same way wherever it appears: on
 * the home page, and in the bell's list (docs/build-plan.md, step 1; the
 * owner, 26 and 27 October 2026). It says what it is, the second line when
 * there is one, and when: an urgent item carries a small deep-red dot and the
 * word "Urgent"; an item whose start-by day has come shows its date bold in
 * wine with a clock (Q3, option (a): three colour families, no amber). Every
 * state is also a word, never a colour alone (docs/product-look.md).
 *
 * No hooks, so the home page draws it on the server and the bell's panel in
 * the browser.
 */

import Link from "next/link";
import { Clock } from "lucide-react";
import { BELL_COPY, standing, whenWords, type WaitingItem } from "@/lib/waiting/items";

function When({ item, today }: { item: WaitingItem; today: string }) {
  const place = standing(item, today);
  const when = whenWords(item, today);
  return (
    <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[15px] leading-[1.5]">
      {place === "urgent" ? (
        <span className="inline-flex items-center gap-1.5 font-semibold text-error">
          <span aria-hidden="true" className="size-2 rounded-full bg-error" />
          {BELL_COPY.urgent}
        </span>
      ) : null}
      {when ? (
        place === "later" ? (
          <span className="text-muted">{when}</span>
        ) : (
          <span className="inline-flex items-center gap-1.5 font-semibold text-primary">
            <Clock aria-hidden="true" size={20} strokeWidth={2} />
            {when}
          </span>
        )
      ) : null}
    </p>
  );
}

/** The card on the home page: what, when, and its button. */
export default function WaitingCard({ item, today }: { item: WaitingItem; today: string }) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-5 py-4">
      <div className="min-w-0">
        <p className="font-medium text-text text-[18px] leading-[1.4]">{item.what}</p>
        {item.detail ? <p className="mt-1 text-muted text-[15px] leading-[1.5]">{item.detail}</p> : null}
        <When item={item} today={today} />
      </div>
      <Link
        href={item.href}
        aria-label={`${item.action}: ${item.what}`}
        className="inline-flex shrink-0 items-center justify-center min-h-[44px] px-5 rounded-md bg-primary text-on-primary text-[15px] font-medium hover:bg-primary-hover focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2"
      >
        {item.action}
      </Link>
    </li>
  );
}

/** The same item in the bell's list: the whole row opens it. */
export function WaitingRow({ item, today, onOpen }: { item: WaitingItem; today: string; onOpen?: () => void }) {
  return (
    <li>
      <Link
        href={item.href}
        onClick={onOpen}
        className="block rounded-lg px-3 py-2.5 transition-colors duration-150 hover:bg-text/[0.06] active:bg-text/[0.12] focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2"
      >
        <span className="block font-medium text-text text-[16px] leading-[1.4]">{item.what}</span>
        {item.detail ? <span className="block text-muted text-[14px] leading-[1.5]">{item.detail}</span> : null}
        <When item={item} today={today} />
      </Link>
    </li>
  );
}
