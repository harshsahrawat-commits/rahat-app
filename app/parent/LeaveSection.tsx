"use client";

import { useCallback, useEffect, useState } from "react";
import LeavePanel from "@/components/children-leave/LeavePanel";
import { CHILD_LEAVE_WORDS } from "@/lib/children-leave/leave";
import type { ChildLeave } from "@/lib/children-leave/leave";
import { PROSE } from "@/lib/page-frame";
import { fetchAttendanceRules, fetchChildLeaves, fetchChildTests, giveChildLeaveReason, takeBackChildLeave, tellChildLeave } from "./parent-api";
import { leaveLines, type ChildTest } from "./attendance-rule-view";
import type { ChildRules } from "@/lib/attendance-rules/parent";
import { useParentLists } from "./ParentLists";
import type { Loaded } from "./parent-view";
import { PARENT_COPY } from "./copy";

const words = CHILD_LEAVE_WORDS.parent;

/**
 * "Leave" on a child's page, above the register: a parent tells the school
 * ahead that their child will be away, or on the day itself, and nobody
 * approves it (docs/children-leave.md; the owner's decision 6 of 17 November
 * 2026). The leaves the school holds follow, each with "Take it back" before
 * it begins and "Aarav is back" once it has, and "Give the reason" on one
 * told on its first day without it; a leave the school recorded for a parent
 * who phoned says who recorded it, never their words.
 *
 * It loads on its own, as every section of the page does, and reads the list
 * again after each telling, reason or taking back; what is on screen stays
 * until the new list arrives. The family's "Waiting for you" is read again
 * then too, since "Tell the school why Aarav is away" comes and goes with a
 * leave's reason.
 */
export default function LeaveSection({ studentId, childName }: { studentId: string; childName: string }) {
  const [result, setResult] = useState<Loaded<{ today: string; leaves: ChildLeave[] }> | null>(null);
  const { reread } = useParentLists();

  // What a leave would do to the child's attendance rule, and the tests inside it, for the form (docs/attendance-rules.md).
  // Either read failing only leaves its lines off the form: the telling never waits on them.
  const [rules, setRules] = useState<ChildRules | null>(null);
  const [tests, setTests] = useState<ChildTest[]>([]);
  useEffect(() => {
    let live = true;
    void fetchAttendanceRules(studentId).then((next) => {
      if (live && next.ok) setRules(next.value);
    });
    void fetchChildTests(studentId).then((next) => {
      if (live && next.ok) setTests(next.value);
    });
    return () => {
      live = false;
    };
  }, [studentId]);

  const read = useCallback(() => fetchChildLeaves(studentId), [studentId]);
  useEffect(() => {
    let live = true;
    void read().then((next) => {
      if (live) setResult(next);
    });
    return () => {
      live = false;
    };
  }, [read]);

  return (
    <section id="leave" aria-labelledby="leave-heading" className="scroll-mt-6">
      <h2 id="leave-heading" className="font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight">
        {CHILD_LEAVE_WORDS.heading}
      </h2>
      <p className={`mt-2 text-muted text-[15px] leading-[1.55] ${PROSE}`}>{words.intro(childName)}</p>
      {result === null ? (
        <p role="status" aria-live="polite" className="mt-5 text-muted text-[18px]">
          {PARENT_COPY.loading}
        </p>
      ) : !result.ok ? (
        // The endpoint's own words, unrewritten.
        <p className="mt-5 text-muted text-[18px] leading-[1.6]">{result.error}</p>
      ) : (
        <LeavePanel
          reader="family"
          child={childName}
          today={result.value.today}
          leaves={result.value.leaves}
          mayChange
          onTell={(telling) => tellChildLeave(studentId, telling)}
          onTakeBack={async (leaveId) => {
            const answer = await takeBackChildLeave(studentId, leaveId);
            return answer.ok ? { ok: true } : answer;
          }}
          onGiveReason={(leaveId, given) => giveChildLeaveReason(studentId, leaveId, given)}
          about={(startsOn, endsOn) => leaveLines(childName, rules, tests, startsOn, endsOn)}
          onChanged={() => {
            // A failed second read keeps what is on screen: the telling itself went through.
            void read().then((next) => {
              if (next.ok) setResult(next);
            });
            reread();
          }}
        />
      )}
    </section>
  );
}
