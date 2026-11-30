/**
 * One item of "Waiting for you", drawn the same way wherever it appears: on
 * the home page, and in the bell's list (docs/build-plan.md, step 1; the
 * owner, 26 and 27 October 2026). It says what it is, the second line when
 * there is one, and when: an urgent item carries a small deep-red dot and the
 * word "Urgent"; an item whose start-by day has come shows its date bold in
 * wine with a clock (Q3, option (a): three colour families, no amber). Every
 * state is also a word, never a colour alone (docs/product-look.md).
 *
 * An item that asks only to be known, such as a child marked absent today,
 * carries "I know" in place of its link (`clears`), and one of the person's
 * own promises carries "Done" (`promise`, ./PromiseDoneButton.tsx), and a
 * reminder of theirs whose time has come carries "In an hour" and "Done"
 * (`reminder`, ./ReminderButtons.tsx): the side drawing it hands those
 * buttons in, as it does Clear (./InformationCard.tsx).
 * Rahat's own work, such as a card it proposed, carries the "From Rahat"
 * tag before its words (`fromRahat`; docs/rahat-bar.md, decision 17).
 *
 * No hooks, so the home page draws it on the server and the bell's panel in
 * the browser.
 */

import Link from "next/link";
import { Clock } from "lucide-react";
import { answersInPlace, BELL_COPY, standing, whenWords, type WaitingItem } from "@/lib/waiting/items";

/** The card's button: filled, as the one thing the card asks. */
export const ACTION =
  "inline-flex shrink-0 items-center justify-center min-h-[44px] px-5 rounded-md bg-primary text-on-primary text-[15px] font-medium hover:bg-primary-hover focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2";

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

/** The "From Rahat" tag, drawn as "For your information" draws its "New" tag. */
function FromRahat() {
  return (
    <span className="inline-flex shrink-0 items-center rounded-[6px] border border-primary px-2 text-[15px] font-semibold leading-[1.5] text-primary">
      {BELL_COPY.fromRahat}
    </span>
  );
}

/**
 * The card on the home page: what, when, and its button; `below`, when the
 * side drawing it hands one in, sits under them across the card, as the
 * reasons a parent gives for an absence do (app/parent/AbsenceAnswer.tsx).
 */
export default function WaitingCard({
  item,
  today,
  clear,
  below,
}: {
  item: WaitingItem;
  today: string;
  clear?: React.ReactNode;
  below?: React.ReactNode;
}) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-5 py-4">
      <div className="min-w-0">
        {item.fromRahat ? (
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <FromRahat />
            <span className="font-medium text-text text-[18px] leading-[1.4]">{item.what}</span>
          </p>
        ) : (
          <p className="font-medium text-text text-[18px] leading-[1.4]">{item.what}</p>
        )}
        {item.detail ? <p className="mt-1 text-muted text-[15px] leading-[1.5]">{item.detail}</p> : null}
        <When item={item} today={today} />
      </div>
      {answersInPlace(item) ? (
        item.alsoOpens ? (
          <div className="flex flex-wrap items-center gap-3">
            <Link
              href={item.href}
              aria-label={`${item.alsoOpens}: ${item.what}`}
              className="inline-flex min-h-[44px] items-center justify-center rounded-md border border-edge bg-bg px-5 text-[15px] font-medium text-text hover:bg-text/[0.06] focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2"
            >
              {item.alsoOpens}
            </Link>
            {clear}
          </div>
        ) : (
          clear
        )
      ) : (
        <Link href={item.href} aria-label={`${item.action}: ${item.what}`} className={ACTION}>
          {item.action}
        </Link>
      )}
      {below ? <div className="basis-full min-w-0">{below}</div> : null}
    </li>
  );
}

/**
 * The same item in the bell's list: the whole row opens it, and "I know" sits beside an item that has one. A card
 * from Rahat's re-check has two longer answers ("Keep the substitution", "Call off"; "Keep it", "Cancel that day"),
 * so they sit under its words:
 * beside them, the panel's width left the words one to a line.
 */
export function WaitingRow({
  item,
  today,
  onOpen,
  clear,
}: {
  item: WaitingItem;
  today: string;
  onOpen?: () => void;
  clear?: React.ReactNode;
}) {
  const under = Boolean(item.recheck || item.datedRecheck);
  return (
    <li className={under ? "flex flex-col" : "flex items-start gap-1"}>
      <Link
        href={item.href}
        onClick={onOpen}
        className="block min-w-0 flex-1 rounded-lg px-3 py-2.5 transition-colors duration-150 hover:bg-text/[0.06] active:bg-text/[0.12] focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2"
      >
        {item.fromRahat ? (
          <span className="mb-1 flex">
            <FromRahat />
          </span>
        ) : null}
        <span className="block font-medium text-text text-[16px] leading-[1.4]">{item.what}</span>
        {item.detail ? <span className="block text-muted text-[14px] leading-[1.5]">{item.detail}</span> : null}
        <When item={item} today={today} />
      </Link>
      {answersInPlace(item) ? (under ? <div className="flex justify-end px-3 pb-2">{clear}</div> : clear) : null}
    </li>
  );
}
