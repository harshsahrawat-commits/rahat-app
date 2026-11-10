"use client";

/**
 * The reply Rahat prepared on this conversation (capability 3, R12;
 * lib/requests/prepared.ts), above the conversation's buttons: "Rahat
 * prepared a reply", then the reply card itself, as Your chats draws it
 * (components/app/rahat-card.tsx), with "Send to Ritu Sharma now", Edit and
 * Decline. Its taps go where every staff card's go (POST /api/rahat/card);
 * after one, the page is read again, so the reply shows among the messages,
 * or the card leaves once declined.
 */

import type { ShownCard } from "@/lib/agent/cards";
import { PREPARED_WORDS } from "@/lib/requests/prepared";
import { CardsContext, CardView } from "@/components/app/rahat-card";

export default function PreparedReply({ school, card }: { school: string; card: ShownCard }) {
  return (
    <section aria-labelledby="prepared-reply" className="mt-6 max-w-[860px]">
      <h2 id="prepared-reply" className="text-[18px] font-medium text-text">
        {PREPARED_WORDS.heading}
      </h2>
      <p className="mt-1 text-[15px] leading-[1.5] text-muted">{PREPARED_WORDS.intro}</p>
      <div className="mt-3">
        <CardsContext.Provider value={{ endpoint: "/api/rahat", body: { school } }}>
          <CardView card={card} />
        </CardsContext.Provider>
      </div>
    </section>
  );
}
