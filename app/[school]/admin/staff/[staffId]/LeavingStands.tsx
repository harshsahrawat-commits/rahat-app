/**
 * What still stands on a member of staff after their last day, on their page
 * in School set-up (docs/recheck.md, "A person's last day"): each thing with what
 * happens to it the day after, read by the database's own rules
 * (staff_leaving_stands(), through ./leaving-read.ts). Shown once a last day
 * is saved, while anything stands; it only tells, and offers nothing to press.
 */

import { STAND_ORDER, STANDS_INTRO, standLine, standsHeading, type StandItem } from "@/lib/school/leaving-stands";

const H2 = "font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight";

export default function LeavingStands({ name, leftOn, items }: { name: string; leftOn: string; items: readonly StandItem[] }) {
  if (items.length === 0) return null;
  const sorted = [...items].sort((a, b) => STAND_ORDER.indexOf(a.kind) - STAND_ORDER.indexOf(b.kind));
  return (
    <section aria-labelledby="person-leaving" className="min-w-0 border-t border-border pt-8">
      <h2 id="person-leaving" className={H2}>
        {standsHeading(name, leftOn, items.length)}
      </h2>
      <p className="mt-2 max-w-[60rem] text-[15px] text-muted">{STANDS_INTRO}</p>
      <ul className="mt-3 divide-y divide-border rounded-md border border-border bg-surface">
        {sorted.map((item, i) => {
          const line = standLine(item);
          return (
            <li key={i} className="px-4 py-2 sm:px-5">
              <p className="text-[15px] text-text">{line.what}</p>
              <p className="text-[15px] text-muted">{line.then}</p>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
