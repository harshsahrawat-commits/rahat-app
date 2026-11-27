/**
 * Children below the pass mark on a Section's "How it is doing" pages in
 * Classes (Harsh, 3 November 2026; the approved mock-up): in roll order,
 * each name a plain link (#252) to the child's page, beside what puts them
 * below it (their average in a subject, or their mark in a test).
 */

import { childPageFrom } from "@/lib/school/child-back";

export default function ChildList({
  school,
  from,
  rows,
}: {
  school: string;
  /** The Classes page this list is on, so the child's page can lead back to it (#540). */
  from: string;
  rows: { studentId: string; name: string; roll: string; value: string }[];
}) {
  return (
    <ul className="mt-4 flex flex-col divide-y divide-border rounded-md border border-border bg-surface px-5 sm:px-6">
      {rows.map((r) => (
        <li key={r.studentId} className="flex min-h-[52px] flex-wrap items-center justify-between gap-x-6 gap-y-1 py-2">
          <span className="flex items-baseline gap-4">
            <span className="w-[4.5rem] shrink-0 text-[15px] text-muted tabular-nums">{r.roll}</span>
            <a
              href={childPageFrom(school, r.studentId, from)}
              className="text-[18px] font-medium text-text underline decoration-muted/40 underline-offset-4 hover:decoration-text"
            >
              {r.name}
            </a>
          </span>
          <span className="text-[15px] font-medium text-text tabular-nums">{r.value}</span>
        </li>
      ))}
    </ul>
  );
}
