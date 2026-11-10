"use client";

/**
 * The answer Rahat drafted to one family's question (capability 3, R12;
 * lib/admissions/prepared-answers.ts), under the question on the Questions
 * page: "Rahat prepared an answer", then the answer card itself, as Your
 * chats draws it (components/app/rahat-card.tsx), with Approve, Edit and
 * Decline. Its taps go where every staff card's go (POST /api/rahat/card);
 * after one, the page is read again, so the answer shows as given, or the
 * card leaves once declined and the answer box stays.
 */

import type { ShownCard } from "@/lib/agent/cards";
import { PREPARED_ANSWER_WORDS } from "@/lib/admissions/prepared-answers";
import { CardsContext, CardView } from "@/components/app/rahat-card";

export default function PreparedAnswer({ school, questionId, card }: { school: string; questionId: string; card: ShownCard }) {
  const heading = `prepared-answer-${questionId}`;
  return (
    <section aria-labelledby={heading} className="flex flex-col gap-1">
      <h3 id={heading} className="text-[18px] font-medium text-text">
        {PREPARED_ANSWER_WORDS.heading}
      </h3>
      <p className="text-[15px] leading-[1.5] text-muted">{PREPARED_ANSWER_WORDS.intro}</p>
      <div className="mt-2">
        <CardsContext.Provider value={{ endpoint: "/api/rahat", body: { school } }}>
          <CardView card={card} />
        </CardsContext.Provider>
      </div>
    </section>
  );
}
