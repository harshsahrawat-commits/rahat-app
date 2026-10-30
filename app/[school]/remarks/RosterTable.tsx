/**
 * The children of a class with the person's remark about each: roll number,
 * name (opening the child's page), "Written" or "Not written yet", and Write
 * or Change, which opens the remark. The Class teacher's list adds what the
 * subject teachers have written. Used by a group's list and by the Class
 * teacher's list in app/[school]/remarks.
 *
 * No hooks: it renders on the server. A wide table scrolls inside its own box.
 */

import Link from "next/link";
import type { ReactNode } from "react";
import { REMARKS_COPY as COPY } from "./copy";

export type RosterTableRow = {
  studentId: string;
  name: string;
  rollNo: string | null;
  section: string;
  remarkId: string | null;
  /** Where Write or Change leads: the child's remark page. */
  href: string;
  /** The Class teacher's list: what the subject teachers have written. */
  extra?: ReactNode;
};

export default function RosterTable({
  school,
  rows,
  showSection,
  yours,
  extraHeading,
}: {
  school: string;
  rows: RosterTableRow[];
  /** A group drawing on more than one Section shows each child's. */
  showSection: boolean;
  yours: string;
  extraHeading?: string;
}) {
  const cell = "px-4 py-3 text-left align-top";
  return (
    <div className="mt-4 overflow-x-auto rounded-md border border-border bg-bg">
      <table className="w-full min-w-[640px] border-collapse text-[18px]">
        <thead>
          <tr className="border-b border-border text-[15px] text-muted">
            <th scope="col" className={`${cell} w-24 font-medium`}>
              {COPY.group.columns.roll}
            </th>
            <th scope="col" className={`${cell} font-medium`}>
              {COPY.group.columns.child}
            </th>
            <th scope="col" className={`${cell} font-medium`}>
              {yours}
            </th>
            {extraHeading ? (
              <th scope="col" className={`${cell} font-medium`}>
                {extraHeading}
              </th>
            ) : null}
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {rows.map((r) => (
            <tr key={r.studentId}>
              <td className={`${cell} tabular-nums text-muted text-[15px]`}>{r.rollNo ?? COPY.dash}</td>
              <th scope="row" className={`${cell} font-medium`}>
                <Link href={`/${school}/students/${r.studentId}`} className="text-text hover:underline underline-offset-4 decoration-muted">
                  {r.name}
                </Link>
                {showSection && r.section ? <span className="ml-2 text-[15px] font-normal text-muted">{r.section}</span> : null}
              </th>
              <td className={cell}>
                <span className="flex flex-wrap items-center gap-x-4 gap-y-1">
                  <span className={r.remarkId ? "text-text" : "text-muted"}>{r.remarkId ? COPY.status.written : COPY.status.notYet}</span>
                  <Link
                    href={r.href}
                    aria-label={`${r.remarkId ? COPY.change : COPY.write}: ${r.name}`}
                    className="inline-flex min-h-[44px] items-center text-[15px] font-medium text-primary underline underline-offset-4 decoration-primary/40 hover:decoration-primary"
                  >
                    {r.remarkId ? COPY.change : COPY.write}
                  </Link>
                </span>
              </td>
              {extraHeading ? <td className={`${cell} text-[15px] leading-[1.5]`}>{r.extra}</td> : null}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
