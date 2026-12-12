"use client";

/**
 * "To decide" on the Leave page, for whoever approves leave: each
 * application waiting for them, the soonest first, with the person's name,
 * the kind and dates, the days it would count, what is left of that kind for
 * them, who else is away then, and their note. Approve in one press; Decline
 * asks for an optional reason the person reads, at most 300 characters.
 * Rahat never decides anything itself (the owner, 17 November 2026). The
 * first to decide settles it (decide_leave()); a later press is refused in
 * words. An application whose last day has passed can no longer be approved
 * (decide_leave(), leave_when), so it carries no Approve: its words say to
 * decline it and record the days, which is the way the database leaves open.
 *
 * A training she chose herself (audit F-178) carries "Paid leave", which
 * approves it as she applied, off her paid days, and "Unpaid leave", which
 * approves it as Leave without pay, in place of Approve.
 */

import { useState } from "react";
import { decideLeave } from "@/app/actions/leave";
import { datesInWords } from "@/lib/leave/view";
import { FIELD_LIMITS } from "@/lib/text-input";
import { PrimaryButton, SecondaryButton, TextButton } from "../admin/ui/buttons";
import { FormMessage, TextAreaField } from "../admin/ui/fields";
import { useCoverAction } from "../cover/voice";
import { LEAVE_COPY } from "./copy";
import type { LeaveToDecide } from "./read";

const D = LEAVE_COPY.decide;

export default function ToDecide({ slug, today, items }: { slug: string; today: string; items: readonly LeaveToDecide[] }) {
  if (items.length === 0) return <p className="mt-3 text-[18px] text-text">{D.none}</p>;
  return (
    <ul className="mt-3 grid gap-4 xl:grid-cols-2">
      {items.map((l) => (
        <Item key={l.id} slug={slug} over={l.endsOn < today} item={l} />
      ))}
    </ul>
  );
}

function Item({ slug, over, item }: { slug: string; over: boolean; item: LeaveToDecide }) {
  const action = useCoverAction();
  const [declining, setDeclining] = useState(false);
  const [reason, setReason] = useState("");
  const when = datesInWords(item.startsOn, item.endsOn, item.half);
  const fieldId = `decline-${item.id}`;
  return (
    <li className="rounded-md border border-border bg-surface px-5 py-4">
      <p className="text-[18px] font-semibold leading-[1.35] text-text">{D.asks(item.name, item.typeName)}</p>
      <p className="mt-1 text-[16px] leading-[1.45] text-text">
        {when} · {D.days(item.days)}
      </p>
      <ul className="mt-2 space-y-0.5 text-[15px] leading-[1.45] text-muted">
        {item.daysLeft ? <li>{D.daysLeft(item.daysLeft)}</li> : null}
        <li>{item.alsoAway.length > 0 ? D.alsoAway(item.alsoAway.join(", ")) : D.nobodyElse}</li>
        {item.note ? <li className="text-text">{D.note(item.note)}</li> : null}
        {item.training ? <li className="text-text">{D.training(item.typeName)}</li> : null}
      </ul>

      {declining ? (
        <div className="mt-4 space-y-3">
          <TextAreaField
            id={fieldId}
            label={D.reason}
            hint={D.reasonHint}
            value={reason}
            rows={2}
            maxLength={FIELD_LIMITS.leaveDeclineReason}
            onChange={(e) => setReason(e.target.value)}
          />
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <PrimaryButton
              type="button"
              busy={action.pending}
              onClick={() =>
                action.run(() => decideLeave(slug, item.id, false, reason.trim() || null), { doneMessage: D.declined(item.name, reason.trim() !== ""), aloud: true })
              }
            >
              {D.confirmDecline}
            </PrimaryButton>
            <TextButton type="button" onClick={() => setDeclining(false)}>
              {D.keep}
            </TextButton>
            <FormMessage error={action.error} done={action.done} />
          </div>
        </div>
      ) : (
        <>
          {over ? <p className="mt-3 text-[15px] leading-[1.45] text-text">{D.over}</p> : null}
          <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2">
            {over || !item.training ? null : (
              <>
                <PrimaryButton
                  type="button"
                  busy={action.pending}
                  aria-label={D.paidAria(item.name, when)}
                  onClick={() => action.run(() => decideLeave(slug, item.id, true, null), { doneMessage: D.approvedPaid(item.name), aloud: true })}
                >
                  {D.paid}
                </PrimaryButton>
                <SecondaryButton
                  type="button"
                  busy={action.pending}
                  aria-label={D.unpaidAria(item.name, when)}
                  onClick={() => action.run(() => decideLeave(slug, item.id, true, null, true), { doneMessage: D.approvedUnpaid(item.name), aloud: true })}
                >
                  {D.unpaid}
                </SecondaryButton>
              </>
            )}
            {over || item.training ? null : (
              <PrimaryButton
                type="button"
                busy={action.pending}
                aria-label={D.approveAria(item.name, when)}
                onClick={() => action.run(() => decideLeave(slug, item.id, true, null), { doneMessage: D.approved(item.name), aloud: true })}
              >
                {D.approve}
              </PrimaryButton>
            )}
            <SecondaryButton type="button" aria-label={D.declineAria(item.name, when)} onClick={() => setDeclining(true)}>
              {D.decline}
            </SecondaryButton>
            <FormMessage error={action.error} done={action.done} />
          </div>
        </>
      )}
    </li>
  );
}
