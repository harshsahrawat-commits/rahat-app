"use client";

import { useEffect, useState } from "react";
import { fetchRemarks } from "./parent-api";
import { meetingHeading, remarkByline, remarkTitle, type ChildRemarks } from "./remarks-view";
import type { Loaded } from "./parent-view";
import { PARENT_COPY } from "./copy";
import { PROSE } from "@/lib/page-frame";

const COPY = PARENT_COPY.remarks;

/**
 * A child's remarks on their page (step 1's remarks flow): what the child's
 * teachers wrote for each parent-teacher meeting, once the Class teacher has
 * shared them after it, the newest meeting first. What shows is decided in
 * remarks-view.ts; this component fetches and draws.
 *
 * Each remark is a card: its subject (or "About Aarav as a whole" for the
 * remark about the child as a whole, which comes first and takes the whole
 * row), the teacher's words as they wrote them, and their name beneath (a
 * decision of 21 September 2026) with the day they wrote it (audit F-267). As many cards a row as the column has room
 * for, measured on the column itself, since the menu and the rail take their
 * share (#94).
 */
export default function RemarksSection({ studentId, childName }: { studentId: string; childName: string }) {
  const [result, setResult] = useState<Loaded<ChildRemarks> | null>(null);

  useEffect(() => {
    let live = true;
    setResult(null);
    void fetchRemarks(studentId).then((next) => {
      if (live) setResult(next);
    });
    return () => {
      live = false;
    };
  }, [studentId]);

  return (
    // "remarks" is where an item about newly shared remarks will open.
    <section id="remarks" aria-labelledby="remarks-heading" className="scroll-mt-6">
      <h2 id="remarks-heading" className="font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight">
        {COPY.heading}
      </h2>

      {result === null ? (
        <p role="status" aria-live="polite" className="mt-5 text-muted text-[18px]">
          {PARENT_COPY.loading}
        </p>
      ) : !result.ok ? (
        // The endpoint's own words, unrewritten.
        <p className="mt-5 text-muted text-[18px] leading-[1.6]">{result.error}</p>
      ) : result.value.meetings.length === 0 ? (
        <p className={`mt-5 text-text text-[18px] leading-[1.6] ${PROSE}`}>{COPY.none}</p>
      ) : (
        <>
          <p className={`mt-2 text-muted text-[15px] leading-[1.55] ${PROSE}`}>{COPY.hint}</p>
          {result.value.meetings.map((meeting) => (
            <div key={meeting.sharedAt} className="mt-8">
              <h3 className="font-heading font-semibold text-text text-[20px] leading-[1.25]">{meetingHeading(meeting)}</h3>
              <div className="@container">
                <ul className="mt-4 grid gap-5 @3xl:grid-cols-2">
                  {meeting.remarks.map((remark) => (
                    <li key={remark.remarkId} className={`min-w-0 ${remark.subject === null ? "@3xl:col-span-2" : ""}`}>
                      <article aria-label={remarkTitle(remark, childName)} className="rounded-md border border-border bg-bg px-5 py-4">
                        <h4 className="font-heading font-semibold text-text text-[18px] leading-[1.3]">{remarkTitle(remark, childName)}</h4>
                        <p className="mt-2 max-w-[75ch] whitespace-pre-line text-text text-[18px] leading-[1.6]">{remark.body}</p>
                        <p className="mt-3 text-muted text-[15px]">{remarkByline(remark)}</p>
                      </article>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          ))}
        </>
      )}
    </section>
  );
}
