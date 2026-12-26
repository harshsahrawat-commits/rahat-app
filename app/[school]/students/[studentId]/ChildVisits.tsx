/**
 * "Medical room" on a child's page, under his health (Harsh, 22 December
 * 2026): each visit, the latest first, for whoever reads his full health
 * (medical_visits' read rule, 20261223200000). The visits are written and
 * marked on the Medical room page alone, so there is nothing to press here.
 */

import { receivedAt } from "@/lib/admissions/applications";
import type { Visit } from "@/lib/medical-room/reads";
import { endingElsewhere, familyLine, finishedByLine, reasonLine, VISIT_COPY } from "@/lib/medical-room/visits";
import { VISITS_COPY as w } from "./copy";

/** The visits shown at once; the rest open on a tap. */
const SHOWN = 10;

export default function ChildVisits({ visits, today }: { visits: readonly Visit[]; today: string }) {
  const earlier = visits.slice(SHOWN);
  return (
    <section aria-labelledby="visits-heading" className="mt-10">
      <h2 id="visits-heading" className="font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight">
        {w.heading}
      </h2>
      {visits.length === 0 ? <p className="mt-3 text-[15px] text-muted">{w.none}</p> : <List visits={visits.slice(0, SHOWN)} today={today} />}
      {earlier.length > 0 ? (
        <details className="mt-4">
          <summary className="min-h-[44px] cursor-pointer py-2 text-[16px] text-text underline underline-offset-4 decoration-muted/40">{w.earlier}</summary>
          <List visits={earlier} today={today} />
        </details>
      ) : null}
    </section>
  );
}

function List({ visits, today }: { visits: readonly Visit[]; today: string }) {
  return (
    <ul className="mt-4 grid gap-x-10 gap-y-4 lg:grid-cols-2 2xl:grid-cols-3">
      {visits.map((v) => {
        const wrong = v.in_error_at !== null;
        const told = familyLine(v);
        const finished = finishedByLine(v);
        const words = wrong ? "text-muted line-through" : "text-text";
        return (
          <li key={v.id} className="text-[15px] leading-[1.5]">
            <span className={`block whitespace-pre-line break-words text-[18px] ${words}`}>{reasonLine(v.reason, v.details)}</span>
            {v.given ? <span className={`block whitespace-pre-line break-words text-[16px] ${words}`}>{w.given(v.given)}</span> : null}
            <span className="block text-text">{wrong ? VISIT_COPY.wrongEntryBy(v.in_error_by_name ?? "", receivedAt(v.in_error_at!)) : endingElsewhere(v, today)}</span>
            {told ? <span className="block text-muted">{told}</span> : null}
            <span className="block text-muted">{w.byLine(v.written_by_name, receivedAt(v.came_at))}</span>
            {finished ? <span className="block text-muted">{finished}</span> : null}
          </li>
        );
      })}
    </ul>
  );
}
