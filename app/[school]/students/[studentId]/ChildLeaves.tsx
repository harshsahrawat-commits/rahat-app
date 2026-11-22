"use client";

/**
 * "Leave" on a child's record (docs/children-leave.md): the leaves the
 * family told the school about and those recorded for a parent who phoned,
 * for whoever may read them (the child's Class teacher, the principal, the
 * office and the admin). The Class teacher, the office and the admin also
 * record one here, give the reason of one told without it, and take one
 * back; the principal reads only. Nobody
 * approves a child's leave (the owner's decision 6 of 17 November 2026).
 *
 * The list is held here and replaced by what each action answers, so a
 * change shows at once without the page being read again (#252). When a
 * change was saved but the leaves could not be read again, the page is
 * loaded again rather than left showing a list without it.
 */

import { useState } from "react";
import { giveChildLeaveReason, recordChildLeave, takeBackChildLeave } from "@/app/actions/child-leave";
import LeavePanel from "@/components/children-leave/LeavePanel";
import { CHILD_LEAVE_WORDS, type ChildLeave } from "@/lib/children-leave/leave";
import { COULDNT_REACH } from "@/lib/documents/words";

const H2 = "font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight";
const words = CHILD_LEAVE_WORDS.staff;

export default function ChildLeaves({
  school,
  studentId,
  first,
  today,
  leaves: read,
  mayRecord,
  ownChild,
}: {
  school: string;
  studentId: string;
  first: string;
  today: string;
  leaves: ChildLeave[];
  mayRecord: boolean;
  /** The person is also this child's parent, so what they record is saved as told by the family. */
  ownChild: boolean;
}) {
  const [leaves, setLeaves] = useState(read);
  /** What an action answered: the leaves as they now stand, or none read, and then a plain reload shows them. */
  const show = (now: ChildLeave[] | null) => {
    if (now) setLeaves(now);
    else window.location.reload();
  };

  return (
    <section id="leave" aria-labelledby="child-leave" className="mt-10 scroll-mt-6">
      <h2 id="child-leave" className={H2}>
        {CHILD_LEAVE_WORDS.heading}
      </h2>
      <p className="mt-2 max-w-[70ch] text-[15px] leading-[1.55] text-muted">{mayRecord ? words.intro(first) : words.readOnly(first)}</p>
      <LeavePanel
        reader="school"
        child={first}
        today={today}
        leaves={leaves}
        mayChange={mayRecord}
        ownChild={ownChild}
        onTell={async (telling) => {
          const done = await recordChildLeave(school, { studentId, ...telling }).catch(() => null);
          if (!done) return { ok: false, error: COULDNT_REACH };
          if (!done.ok) return done;
          show(done.leaves);
          return { ok: true };
        }}
        onTakeBack={async (leaveId) => {
          const done = await takeBackChildLeave(school, { studentId, leaveId }).catch(() => null);
          if (!done) return { ok: false, error: COULDNT_REACH };
          if (!done.ok) return done;
          show(done.leaves);
          return { ok: true };
        }}
        onGiveReason={async (leaveId, given) => {
          const done = await giveChildLeaveReason(school, { studentId, leaveId, ...given }).catch(() => null);
          if (!done) return { ok: false, error: COULDNT_REACH };
          if (!done.ok) return done;
          show(done.leaves);
          return { ok: true };
        }}
        onChanged={() => {}}
      />
    </section>
  );
}
