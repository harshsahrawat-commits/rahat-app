"use client";

/**
 * The cards Rahat proposed for a Fit my school request, drawn as the Rahat
 * bar draws every card (components/app/rahat-card.tsx), with Approve and Not
 * now (the owner's words for this page, 8 December 2026). Their taps go where
 * every staff card's go (POST /api/rahat/card); nothing changes until she
 * presses Approve (D-0012), and the request follows its card in the database.
 */

import type { ShownCard } from "@/lib/agent/cards";
import { CardsContext, CardView } from "@/components/app/rahat-card";
import { FIT_WORDS } from "@/lib/fit/words";

export default function FitCards({ school, cards }: { school: string; cards: ShownCard[] }) {
  return (
    <CardsContext.Provider value={{ endpoint: "/api/rahat", body: { school } }}>
      <div className="flex flex-col gap-3">
        {cards.map((card) => (
          <CardView key={card.id} card={card} declineLabel={FIT_WORDS.notNow} />
        ))}
      </div>
    </CardsContext.Provider>
  );
}
