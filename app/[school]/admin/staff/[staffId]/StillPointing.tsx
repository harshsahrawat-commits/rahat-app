/**
 * What still points at a member of staff the day after their last day, on
 * their page in School set-up (the leaving plan, L14): each thing nobody has
 * taken on, with what the admin can do about it, read by the database's own
 * rules (leaver_loose_ends(), through ./leaving-read.ts). The admin's card in
 * "Waiting for you" opens here (#still-pointing), and both go once the last
 * thing is taken on. It only tells, and offers nothing to press.
 */

import { DAY_AFTER_WORDS, looseLine, type LooseEnd } from "@/lib/leaving/day-after-card";

const H2 = "font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight";

export default function StillPointing({ name, items }: { name: string; items: readonly LooseEnd[] }) {
  if (items.length === 0) return null;
  return (
    <section id="still-pointing" aria-labelledby="person-still-pointing" className="mt-6 min-w-0 scroll-mt-6 rounded-md border border-border bg-surface px-4 py-4 sm:px-5">
      <h2 id="person-still-pointing" className={H2}>
        {DAY_AFTER_WORDS.heading(name, items.length)}
      </h2>
      <p className="mt-2 max-w-[60rem] text-[15px] text-muted">{DAY_AFTER_WORDS.intro}</p>
      <ul className="mt-3 divide-y divide-border">
        {items.map((item, i) => {
          const line = looseLine(item);
          return (
            <li key={i} className="py-2">
              <p className="text-[15px] text-text">{line.what}</p>
              <p className="text-[15px] text-muted">{line.then}</p>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
