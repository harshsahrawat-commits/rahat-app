/**
 * The children of a class with the person's remarks about each: roll number,
 * name (opening the child's page), how many of hers are waiting for the
 * meeting ("2 written") or "Not written yet", and Write or Add, which opens
 * the child's remark page, where she writes another or changes one (several
 * through the term, audit F-267). The Class teacher's list adds what the
 * subject teachers have written. Used by a group's list and by the Class
 * teacher's list in app/[school]/remarks.
 *
 * No hooks: it renders on the server. A wide table scrolls inside its own box.
 * Write and Add move inside Remarks, so they are NudgedLinks (#252); the
 * child's name leads out of Remarks and stays a plain link.
 */

import Link from "next/link";
import type { ReactNode } from "react";
import { REMARKS_COPY as COPY } from "./copy";
import NudgedLink from "./NudgedLink";

export type RosterTableRow = {
  studentId: string;
  name: string;
  rollNo: string | null;
  section: string;
  /** How many of the person's remarks about the child are waiting for the meeting. */
  mine: number;
  /** Where Write or Add leads: the child's remark page. */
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
                  <span className={r.mine > 0 ? "text-text" : "text-muted"}>{r.mine > 0 ? COPY.status.written(r.mine) : COPY.status.notYet}</span>
                  <NudgedLink
                    href={r.href}
                    ariaLabel={`${r.mine > 0 ? COPY.add : COPY.write}: ${r.name}`}
                    className="inline-flex min-h-[44px] items-center text-[15px] font-medium text-primary underline underline-offset-4 decoration-primary/40 hover:decoration-primary"
                  >
                    {r.mine > 0 ? COPY.add : COPY.write}
                  </NudgedLink>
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
