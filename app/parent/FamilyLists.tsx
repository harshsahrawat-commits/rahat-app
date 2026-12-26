"use client";

/**
 * "Waiting for you" and "For your information" on a parent page, drawn as the
 * staff home draws them (app/[school]/page.tsx): each heading always shows,
 * a quiet day is a muted tick and two words, and a list that could not be
 * read says so, never "All clear" (the owner, 29 October 2026). A child's
 * page shows that child's items, and a notice that reached them and a brother
 * or sister too; the family page shows every child's (`studentId` left out).
 * Clear all beside each heading clears what is shown under it, never an
 * absence the family may still explain nor anything that needs an answer
 * (lib/waiting/clear-all.ts).
 * An absence the family may still explain carries "Tell Ritu Sharma why"
 * under it (./AbsenceAnswer.tsx; capability 3, R7).
 */

import { useState } from "react";
import WaitingCard from "@/components/app/WaitingCard";
import InformationCard from "@/components/app/InformationCard";
import QuietLine from "@/components/app/QuietLine";
import { clearedByAll, newsClearedByAll } from "@/lib/waiting/clear-all";
import { INFO_COPY } from "@/lib/waiting/information";
import { BELL_COPY } from "@/lib/waiting/items";
import { isAbout, type Whose } from "@/lib/parent/waiting";
import { PARENT_COPY } from "./copy";
import AbsenceAnswer from "./AbsenceAnswer";
import ListClearButton, { ListClearAllButton } from "./ListClearButton";
import type { ParentLists } from "./parent-api";
import { useParentLists } from "./ParentLists";

const HEADING = "font-heading font-semibold text-text text-[26px]";
const HEAD = "flex flex-wrap items-center justify-between gap-x-4 gap-y-2";
const LIST = "mt-5 divide-y divide-border rounded-md border border-border bg-surface";
const LINE = "mt-3 text-[18px] leading-[1.55]";

export default function FamilyLists({ studentId }: { studentId?: string }) {
  const { lists } = useParentLists();
  const mine = <T extends Whose>(items: T[]) => (studentId ? items.filter((i) => isAbout(i, studentId)) : items);

  const waiting = lists?.ok ? mine(lists.value.waiting) : [];
  const information = lists?.ok ? mine(lists.value.information) : [];

  return (
    <div className="min-w-0 space-y-12">
      <section aria-labelledby="waiting">
        <div className={HEAD}>
          <h2 id="waiting" className={HEADING}>
            {BELL_COPY.heading}
          </h2>
          <ListClearAllButton items={clearedByAll(waiting)} heading={BELL_COPY.heading} />
        </div>
        {lists === null ? (
          <p role="status" className={`${LINE} text-muted`}>
            {PARENT_COPY.loading}
          </p>
        ) : !lists.ok ? (
          <p className={`${LINE} text-text`}>{BELL_COPY.failed}</p>
        ) : waiting.length > 0 ? (
          <ul className={LIST}>
            {waiting.map((item) => (
              item.absence ? (
                <AbsenceCard key={`${item.schoolId}:${item.key}`} item={item} today={lists.value.today} />
              ) : (
                <WaitingCard
                  key={`${item.schoolId}:${item.key}`}
                  item={item}
                  today={lists.value.today}
                  clear={<ListClearButton item={item} />}
                />
              )
            ))}
          </ul>
        ) : (
          <QuietLine short={BELL_COPY.quiet} sentence={BELL_COPY.none} className={LINE} />
        )}
      </section>

      <section aria-labelledby="for-your-information">
        <div className={HEAD}>
          <h2 id="for-your-information" className={HEADING}>
            {INFO_COPY.heading}
          </h2>
          <ListClearAllButton items={newsClearedByAll(information)} heading={INFO_COPY.heading} />
        </div>
        {lists === null ? (
          <p role="status" className={`${LINE} text-muted`}>
            {PARENT_COPY.loading}
          </p>
        ) : !lists.ok ? (
          <p className={`${LINE} text-text`}>{INFO_COPY.failed}</p>
        ) : information.length > 0 ? (
          <ul className={LIST}>
            {information.map((item) => (
              <InformationCard
                key={`${item.schoolId}:${item.key}`}
                item={item}
                showDay
                clear={<ListClearButton item={item} />}
                below={item.absence ? <AbsenceAnswer item={item} compact /> : undefined}
              />
            ))}
          </ul>
        ) : (
          <QuietLine short={INFO_COPY.quiet} sentence={INFO_COPY.none} className={LINE} />
        )}
      </section>
    </div>
  );
}

/**
 * Today's absence, which the family may still explain: the reasons lead and
 * Clear is the quiet button beside them, and once a reason is sent Clear
 * goes, since the school has been told and the card asks nothing more
 * (#764; the owner, 11 November 2026).
 */
function AbsenceCard({ item, today }: { item: ParentLists["waiting"][number]; today: string }) {
  const [told, setTold] = useState(false);
  return (
    <WaitingCard
      item={item}
      today={today}
      clear={told ? null : <ListClearButton item={item} />}
      below={<AbsenceAnswer item={item} onSent={() => setTold(true)} />}
    />
  );
}
