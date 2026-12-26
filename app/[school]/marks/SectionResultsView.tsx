/**
 * A Section's published results, one table per subject: the children down the
 * side in roll-number order, the tests across in the order they were held,
 * each child's mark (or Absent), and each test's class average along the
 * bottom (the whole group's, empty below five marks). Used by "Your Class"
 * and by "Results you can see" under Marks.
 *
 * No hooks: it renders on the server. A wide table scrolls inside its own box
 * rather than the page.
 */

import Link from "next/link";
import { formatDate } from "@/lib/dates";
import { formatMarks, type MarkValue } from "@/lib/marks/sheet";
import type { SectionResults } from "./results";
import { MARKS_COPY } from "./copy";

const COPY = MARKS_COPY.results;

function cellText(mark: MarkValue | undefined): string {
  // Not in the test's group on its day (or not in the person's reach).
  if (!mark) return COPY.dash;
  // In the group, published with this child blank: never a zero (Harsh, 22 December 2026, audit F-268).
  if (mark.kind === "none") return COPY.noMark;
  return mark.kind === "absent" ? COPY.absent : formatMarks(mark.value);
}

export default function SectionResultsView({ school, results }: { school: string; results: SectionResults }) {
  if (results.children.length === 0) return <p className="mt-3 text-text text-[18px]">{COPY.noChildren}</p>;
  if (results.subjects.length === 0) return <p className="mt-3 text-text text-[18px]">{COPY.noneYet}</p>;
  const cell = "px-3 py-2.5 text-left align-top";
  return (
    <div className="mt-4 space-y-10">
      {results.subjects.map((s) => (
        <section key={s.subject} aria-label={s.subject}>
          <h3 className="font-heading font-semibold text-text text-[22px]">{s.subject}</h3>
          <div className="mt-3 overflow-x-auto rounded-md border border-border bg-bg">
            <table className="w-full border-collapse text-[18px]">
              <thead>
                <tr className="border-b border-border align-bottom text-[15px] text-muted">
                  <th scope="col" className={`${cell} w-16 font-medium`}>
                    {COPY.roll}
                  </th>
                  <th scope="col" className={`${cell} min-w-[12rem] font-medium`}>
                    {COPY.name}
                  </th>
                  {s.tests.map((t) => (
                    <th key={t.id} scope="col" className={`${cell} min-w-[8rem] font-medium`}>
                      <Link href={`/${school}/marks/tests/${t.id}?section=${results.sectionId}`} className="text-text underline underline-offset-4 decoration-muted/50 hover:decoration-text">
                        {t.name}
                      </Link>
                      <span className="block font-normal">{formatDate(t.conductedOn)}</span>
                      <span className="block font-normal">{COPY.outOf(formatMarks(t.maxMarks))}</span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {results.children.map((c) => (
                  <tr key={c.studentId}>
                    <td className={`${cell} tabular-nums text-muted text-[15px]`}>{c.rollNo ?? COPY.dash}</td>
                    <th scope="row" className={`${cell} font-medium`}>
                      <Link href={`/${school}/students/${c.studentId}`} className="text-text hover:underline underline-offset-4 decoration-muted">
                        {c.name}
                      </Link>
                    </th>
                    {s.tests.map((t) => {
                      const mark = results.marks.get(t.id)?.get(c.studentId);
                      return (
                        <td key={t.id} className={`${cell} tabular-nums ${mark?.kind === "absent" ? "text-primary-hover" : "text-text"}`}>
                          {cellText(mark)}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t border-border text-[15px]">
                  <td className={cell} />
                  <th scope="row" className={`${cell} font-medium text-muted`}>
                    {COPY.average}
                  </th>
                  {s.tests.map((t) => (
                    <td key={t.id} className={`${cell} tabular-nums ${t.average === null ? "text-muted" : "text-text"}`}>
                      {t.average !== null ? formatMarks(t.average) : t.averageClosed ? COPY.averageClosed : COPY.averageLater}
                    </td>
                  ))}
                </tr>
              </tfoot>
            </table>
          </div>
        </section>
      ))}
    </div>
  );
}
