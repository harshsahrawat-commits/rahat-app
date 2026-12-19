/**
 * What still stands on a member of staff after their last day, on their page
 * in School set-up (docs/recheck.md, "A person's last day"): each thing with what
 * happens to it the day after, read by the database's own rules
 * (staff_leaving_stands(), through ./leaving-read.ts). Shown once a last day
 * is saved, while anything stands; it only tells, and offers nothing to press.
 */

import { STANDS_INTRO, splitStands, standLine, standsHeading, waitingNowLine, type StandItem } from "@/lib/school/leaving-stands";

const H2 = "font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight";

function StandList({ items }: { items: readonly StandItem[] }) {
  return (
    <ul className="mt-3 divide-y divide-border rounded-md border border-border bg-surface">
      {items.map((item, i) => {
        const line = standLine(item);
        return (
          <li key={i} className="px-4 py-2 sm:px-5">
            <p className="text-[15px] text-text">{line.what}</p>
            <p className="text-[15px] text-muted">{line.then}</p>
          </li>
        );
      })}
    </ul>
  );
}

/** `today` is India's date: with a last day more than a week after it, what waits on them now has its own line (#988). */
export default function LeavingStands({ name, leftOn, today, items }: { name: string; leftOn: string; today: string; items: readonly StandItem[] }) {
  if (items.length === 0) return null;
  const { after, now } = splitStands(items, leftOn, today);
  return (
    <section aria-labelledby="person-leaving" className="min-w-0 border-t border-border pt-8">
      <h2 id="person-leaving" className={H2}>
        {standsHeading(name, leftOn, items.length)}
      </h2>
      <p className="mt-2 max-w-[60rem] text-[15px] text-muted">{STANDS_INTRO}</p>
      {after.length > 0 ? <StandList items={after} /> : null}
      {now.length > 0 ? (
        <>
          <p className="mt-4 max-w-[60rem] text-[15px] font-medium text-text">{waitingNowLine(name)}</p>
          <StandList items={now} />
        </>
      ) : null}
    </section>
  );
}
