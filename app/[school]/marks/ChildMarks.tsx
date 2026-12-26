/**
 * The Marks part of a child's page under Students: their published tests the
 * person may see, newest first, each with the mark (or Absent) and the
 * group's class average (empty below five marks). Step 1's marks flow.
 *
 * No hooks: it renders on the server. A wide table scrolls inside its own box.
 */

import Link from "next/link";
import { formatDate } from "@/lib/dates";
import { CHILD_MARKS_ANCHOR } from "@/lib/memory/child-page-lines";
import { formatMarks } from "@/lib/marks/sheet";
import { MARKS_COPY } from "./copy";
import type { ChildResult } from "./results";

const RESULTS = MARKS_COPY.results;

function markText(r: ChildResult): string {
  if (r.mark.kind === "absent") return RESULTS.absent;
  // Left blank when the test was published: never a zero (Harsh, 22 December 2026, audit F-268).
  if (r.mark.kind === "none") return RESULTS.noMark;
  return RESULTS.markOutOf(formatMarks(r.mark.value), formatMarks(r.maxMarks));
}

export default function ChildMarks({ school, results }: { school: string; results: ChildResult[] }) {
  const cell = "px-3 py-2.5 text-left align-top";
  const cols = RESULTS.childColumns;
  return (
    <section id={CHILD_MARKS_ANCHOR} aria-label={RESULTS.childHeading} className="mt-10">
      <h2 className="font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight">{RESULTS.childHeading}</h2>
      <div className="mt-4 overflow-x-auto rounded-md border border-border bg-bg">
        <table className="w-full border-collapse text-[18px]">
          <thead>
            <tr className="border-b border-border text-[15px] text-muted">
              <th scope="col" className={`${cell} font-medium`}>{cols.subject}</th>
              <th scope="col" className={`${cell} font-medium`}>{cols.test}</th>
              <th scope="col" className={`${cell} font-medium`}>{cols.heldOn}</th>
              <th scope="col" className={`${cell} font-medium`}>{cols.mark}</th>
              <th scope="col" className={`${cell} font-medium`}>{cols.average}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {results.map((r) => (
              <tr key={r.id}>
                <td className={`${cell} text-text`}>{r.subject}</td>
                <td className={cell}>
                  <Link href={`/${school}/marks/tests/${r.id}`} className="text-text underline underline-offset-4 decoration-muted/50 hover:decoration-text">
                    {r.name}
                  </Link>
                </td>
                <td className={`${cell} text-text`}>{formatDate(r.conductedOn)}</td>
                <td className={`${cell} tabular-nums ${r.mark.kind === "absent" ? "text-primary-hover" : "text-text"}`}>{markText(r)}</td>
                <td className={`${cell} tabular-nums ${r.average === null ? "text-muted text-[15px]" : "text-text"}`}>
                  {r.average !== null ? formatMarks(r.average) : r.averageClosed ? RESULTS.averageClosed : RESULTS.averageLater}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
