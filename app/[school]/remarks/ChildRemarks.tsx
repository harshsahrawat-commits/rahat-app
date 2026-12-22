/**
 * The Remarks part of a child's page under Students (step 1's remarks flow):
 * the remarks about the child the person may read, as the table rule on
 * remarks answers it. Those not shared yet come first, read by their writer
 * and the child's Class teacher only, with Change on the person's own; then
 * each meeting's shared remarks, newest first, read by whoever sees the
 * child's details. Each names its writer, its subject and the day it was
 * written, the remark about the child as a whole first; a writer may have
 * several in one subject through the term (Harsh, 5 December 2026, audit
 * F-267), and Change opens that one. "Write a remark" appears for whoever
 * writes remarks about the child.
 *
 * The part is left out when there is nothing to read and nothing to write, so
 * it never says "none" to someone who simply cannot see them.
 *
 * No hooks: it renders on the server.
 */

import Link from "next/link";
import { REMARKS_COPY } from "./copy";
import type { ChildRemark, ChildRemarks as Remarks } from "./read";

const COPY = REMARKS_COPY.child;

function Remark({ remark, change }: { remark: ChildRemark; change: string | null }) {
  return (
    <li className="max-w-[75ch]">
      <p className="text-[15px] text-muted">
        {remark.subject ? COPY.by(remark.writer, remark.subject) : `${COPY.by(remark.writer, null)} · ${COPY.whole}`}
        {` · ${COPY.writtenOn(remark.writtenAt)}`}
        {change ? (
          <>
            {" · "}
            <Link href={change} className="font-medium text-primary underline underline-offset-4 decoration-primary/40 hover:decoration-primary">
              {COPY.change}
            </Link>
          </>
        ) : null}
      </p>
      <p className="mt-1 whitespace-pre-line text-[18px] leading-[1.55] text-text">{remark.body}</p>
    </li>
  );
}

export default function ChildRemarks({
  school,
  studentId,
  remarks,
  writes,
}: {
  school: string;
  studentId: string;
  remarks: Remarks;
  /** The person writes remarks about this child. */
  writes: boolean;
}) {
  if (!writes && remarks.open.length === 0 && remarks.shared.length === 0) return null;
  const back = encodeURIComponent(`/${school}/students/${studentId}`);
  const write = `/${school}/remarks/children/${studentId}?back=${back}`;
  const change = (r: ChildRemark) => (r.mine ? `${write}&subject=${r.subjectId ?? "whole"}&remark=${r.id}` : null);
  return (
    <section aria-label={COPY.heading} className="mt-10">
      <div className="flex flex-wrap items-baseline gap-x-6 gap-y-2">
        <h2 className="font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight">{COPY.heading}</h2>
        {writes ? (
          <Link href={write} className="inline-flex min-h-[44px] items-center text-[15px] font-medium text-primary underline underline-offset-4 decoration-primary/40 hover:decoration-primary">
            {COPY.write}
          </Link>
        ) : null}
      </div>
      {remarks.open.length === 0 && remarks.shared.length === 0 ? <p className="mt-3 text-[15px] text-muted">{COPY.none}</p> : null}
      {remarks.open.length > 0 ? (
        <div className="mt-4">
          <h3 className="font-heading font-semibold text-text text-[20px]">{COPY.open}</h3>
          <p className="mt-1 text-[15px] text-muted">{COPY.openHint}</p>
          <ul className="mt-3 flex flex-col gap-5">
            {remarks.open.map((r) => (
              <Remark key={r.id} remark={r} change={change(r)} />
            ))}
          </ul>
        </div>
      ) : null}
      {remarks.shared.map((round) => (
        <div key={round.sharedAt} className="mt-6">
          <h3 className="font-heading font-semibold text-text text-[20px]">{COPY.sharedOn(round.sharedAt)}</h3>
          <ul className="mt-3 flex flex-col gap-5">
            {round.remarks.map((r) => (
              <Remark key={r.id} remark={r} change={null} />
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}
