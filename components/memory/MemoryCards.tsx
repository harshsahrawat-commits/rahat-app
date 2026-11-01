/**
 * The cards of My memory (layout B, a card per child; components/memory/cards.ts),
 * on both sides: a grid, three across on a laptop, each card with its
 * heading, its newest entries and its link. On the staff side the link is an
 * address; on the parent side it opens the card in place (onOpen).
 *
 * No state of its own, so the staff page renders it on the server and the
 * parent page in the browser.
 */

import { CARD_COPY } from "./copy";
import type { MemoryCard } from "./cards";

const LINK =
  "inline-flex min-h-[44px] items-center text-left text-[15px] font-medium text-primary underline-offset-4 hover:text-primary-hover hover:underline";

export default function MemoryCards({ cards, onOpen }: { cards: readonly MemoryCard[]; onOpen?: (key: string) => void }) {
  return (
    <ul className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
      {cards.map((card) => (
        <li key={card.key} className="flex min-w-0 flex-col rounded-xl border border-border bg-surface p-5">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 pb-3">
            <h3 className="min-w-0 text-[22px] font-semibold leading-[1.25] text-text">{card.heading}</h3>
            {card.sub ? <p className="text-[15px] leading-[1.5] text-muted">{card.sub}</p> : null}
          </div>
          {card.entries.length > 0 ? (
            card.entries.map((e) => (
              <div key={e.entryId} className="border-t border-border py-3">
                <p className={`line-clamp-3 whitespace-pre-line text-[18px] leading-[1.45] ${e.closed ? "text-muted" : "text-text"}`}>{e.body}</p>
                {e.tag ? <p className="mt-1 text-[15px] leading-[1.5] text-muted">{e.tag}</p> : null}
              </div>
            ))
          ) : (
            <p className="border-t border-border py-3 text-[15px] leading-[1.5] text-muted">{card.empty}</p>
          )}
          {card.link ? (
            <div className="mt-auto pt-1">
              {card.link.href ? (
                // A plain link, not next/link: on a long page Next.js 15.5 can stall an in-app move (#252).
                <a href={card.link.href} aria-label={CARD_COPY.linkLabel(card.link.text, card.heading)} className={LINK}>
                  {card.link.text}
                </a>
              ) : onOpen ? (
                <button
                  type="button"
                  onClick={() => onOpen(card.key)}
                  aria-label={CARD_COPY.linkLabel(card.link.text, card.heading)}
                  className={`${LINK} cursor-pointer`}
                >
                  {card.link.text}
                </button>
              ) : null}
            </div>
          ) : null}
        </li>
      ))}
    </ul>
  );
}
