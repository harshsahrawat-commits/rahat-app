"use client";

import { useCallback, useEffect, useState } from "react";
import LeavePanel from "@/components/children-leave/LeavePanel";
import { CHILD_LEAVE_WORDS, leavesAfterLastDay } from "@/lib/children-leave/leave";
import type { ChildLeave } from "@/lib/children-leave/leave";
import { PROSE } from "@/lib/page-frame";
import { fetchChildLeaves, fetchChildTests, giveChildLeaveReason, takeBackChildLeave, tellChildLeave } from "./parent-api";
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
 *
 * After the child's last day (`left`) it shows only the leaves still waiting
 * for their reason, each with "Give the reason", and nothing at all when none
 * waits: the family tells no new leave and takes none back, but what Waiting
 * for you asks of them can still be done (leavesAfterLastDay).
 */
export default function LeaveSection({
  studentId,
  childName,
  rules,
  onToldChanged,
  left = false,
}: {
  studentId: string;
  childName: string;
  /** The child's last day has passed: only leaves still waiting for a reason, with "Give the reason". */
  left?: boolean;
  /** The child's attendance rules, read once for the page (ChildDashboard.tsx): what the form counts a leave against. */
  rules: Loaded<ChildRules> | null;
  /** Called after a telling or a taking back, so the page reads the rules again: a leave told changes what the child can miss. */
  onToldChanged: () => void;
}) {
  const [result, setResult] = useState<Loaded<{ today: string; leaves: ChildLeave[] }> | null>(null);
  const { reread } = useParentLists();

  // The tests inside a leave, for the form (docs/attendance-rules.md). A read that fails only leaves
  // their line off the form: the telling never waits on it.
  const [tests, setTests] = useState<ChildTest[]>([]);
  useEffect(() => {
    let live = true;
    setTests([]);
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

  if (left && (result === null || !result.ok || leavesAfterLastDay(result.value.leaves).length === 0)) return null;

  return (
    <section id="leave" aria-labelledby="leave-heading" className="scroll-mt-6">
      <h2 id="leave-heading" className="font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight">
        {CHILD_LEAVE_WORDS.heading}
      </h2>
      <p className={`mt-2 text-muted text-[15px] leading-[1.55] ${PROSE}`}>{left ? words.introAfterLastDay(childName) : words.intro(childName)}</p>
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
          leaves={left ? leavesAfterLastDay(result.value.leaves) : result.value.leaves}
          mayChange
          reasonsOnly={left}
          onTell={(telling) => tellChildLeave(studentId, telling)}
          onTakeBack={async (leaveId) => {
            const answer = await takeBackChildLeave(studentId, leaveId);
            return answer.ok ? { ok: true } : answer;
          }}
          onGiveReason={(leaveId, given) => giveChildLeaveReason(studentId, leaveId, given)}
          about={(startsOn, endsOn) => leaveLines(childName, rules?.ok ? rules.value : null, tests, startsOn, endsOn)}
          onChanged={() => {
            // A failed second read keeps what is on screen: the telling itself went through.
            void read().then((next) => {
              if (next.ok) setResult(next);
            });
            reread();
            onToldChanged();
          }}
        />
      )}
    </section>
  );
}
