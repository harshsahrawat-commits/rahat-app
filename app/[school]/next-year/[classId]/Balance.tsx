/**
 * A Class's new Sections side by side, beside its list for next year: the
 * children in each against its seats, its share of the Class's thirds, and
 * those with no marks. Once the places are made (`done`) no child is on the
 * list any more, so there is nobody to count in thirds and only the children
 * and the seats stay.
 */

import type { SectionBalance } from "@/lib/school/next-year";
import type { nextYearCopy } from "../copy";

const H2 = "font-heading font-semibold text-text text-[22px] leading-[1.3]";

export default function Balance({ sections, done, copy }: { sections: SectionBalance[]; done: boolean; copy: ReturnType<typeof nextYearCopy> }) {
  const shown = done ? [] : (["top", "middle", "bottom", "none", "closed"] as const).filter(
    // The three thirds always; the other two only when some child is in them.
    (b) => (b !== "none" && b !== "closed") || sections.some((s) => s.bands[b] > 0),
  );
  return (
    <section aria-labelledby="new-sections" className="min-w-0">
      <h2 id="new-sections" className={H2}>
        {copy.balance}
      </h2>
      {done ? null : <p className="mt-1 text-[15px] leading-[1.5] text-muted">{copy.bandsHint}</p>}
      <div className="mt-4 overflow-x-auto rounded-md border border-border">
        <table className="w-full border-collapse text-left text-[15px]">
          <thead>
            <tr className="border-b border-border bg-surface text-muted">
              <td className="px-3 py-2" />
              {sections.map((s) => (
                <th key={s.id} scope="col" className="px-3 py-2 text-[18px] font-semibold text-text">
                  {s.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="tabular-nums">
            <tr className="border-b border-border">
              <th scope="row" className="px-3 py-2 font-medium text-text">
                {copy.list}
              </th>
              {sections.map((s) => (
                <td key={s.id} className={`px-3 py-2 ${s.overSeats ? "font-medium text-primary-hover" : "text-text"}`}>
                  <span className="block text-[18px] font-semibold">{s.children}</span>
                  {s.capacity === null ? null : <span className="block text-[14px]">{copy.seatsFor(s.capacity)}</span>}
                  {s.repeating > 0 ? <span className="block text-[14px] text-muted">{copy.repeating(s.repeating)}</span> : null}
                  {s.alreadyPlaced > 0 ? <span className="block text-[14px] text-muted">{copy.already(s.alreadyPlaced)}</span> : null}
                </td>
              ))}
            </tr>
            {shown.map((b) => (
              <tr key={b} className="border-b border-border last:border-b-0">
                <th scope="row" className="px-3 py-2 font-medium text-text">
                  {copy.bands[b]}
                </th>
                {sections.map((s) => (
                  <td key={s.id} className="px-3 py-2 text-[16px] text-text">
                    {s.bands[b]}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {sections.some((s) => s.overSeats) ? (
        <div className="mt-3 rounded-md border border-primary px-4 py-3 text-[15px] leading-[1.5] text-text">
          {sections
            .filter((s) => s.overSeats)
            .map((s) => (
              <p key={s.id} className="font-medium">
                {copy.over(s.label, s.children, s.capacity!)}
              </p>
            ))}
          <p className="mt-1 text-muted">{copy.overHint}</p>
        </div>
      ) : null}
    </section>
  );
}
