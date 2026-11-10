"use client";

/**
 * The sign-in fix Rahat prepared for the office on a conversation about a
 * child (requests, R9; lib/requests/sign-in-fix.ts): what is wrong with the
 * child's parent's sign-in, and the step that puts it right. "Send it again"
 * emails the welcome once more, only on the clerk's tap
 * (app/actions/parent-sign-in.ts, sendWelcomeAgain); the other cases open the
 * child's record, where the office gives or corrects the sign-in. Once
 * "Send it again" is answered, its outcome takes the question's place (#721),
 * so the clerk never reads a question beside its answer; a refusal keeps the
 * question and the button, to try again.
 */

import { useState, useTransition } from "react";
import { sendWelcomeAgain } from "@/app/actions/parent-sign-in";
import { SIGN_IN_FIX_WORDS as words, type SignInFix as Fix } from "@/lib/requests/sign-in-fix";
import { SecondaryButton } from "../../admin/ui/buttons";

const LINK =
  "inline-flex min-h-[44px] items-center rounded-md border border-edge bg-bg px-4 py-2 text-[15px] font-medium text-text hover:border-muted focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2";

export default function SignInFix({ school, studentId, first, fix }: { school: string; studentId: string; first: string; fix: Fix }) {
  const [pending, startTransition] = useTransition();
  const [done, setDone] = useState<{ ok: true; email: string; emailed: boolean } | { ok: false; error: string } | null>(null);
  const record = `/${school}/students/${studentId}#parent-sign-in`;

  const answered = fix.kind === "resend" && done?.ok === true ? (done.emailed ? words.sent(done.email) : words.notSent) : null;
  const line =
    fix.kind === "resend"
      ? words.resend(fix.parent, fix.email, fix.madeOn)
      : fix.kind === "none"
        ? words.none(first)
        : fix.kind === "denied"
          ? words.denied(fix.parent, first)
          : words.unconfirmed(fix.parent, first);

  return (
    <aside aria-label={words.heading(first)} className="mt-6 max-w-[860px] rounded-md border border-border bg-surface px-5 py-4">
      <p className="text-[15px] font-medium text-muted">{words.heading(first)}</p>
      {answered ? (
        <p role="status" className="mt-1 text-[18px] leading-[1.5] text-text">
          {answered}
        </p>
      ) : (
        <p className="mt-1 text-[18px] leading-[1.5] text-text">{line}</p>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-3">
        {fix.kind === "resend" && !done?.ok ? (
          <SecondaryButton
            type="button"
            busy={pending}
            onClick={() =>
              startTransition(async () => {
                setDone(await sendWelcomeAgain(school, { studentId, guardianId: fix.guardianId }));
              })
            }
          >
            {pending ? words.sending : words.resendButton}
          </SecondaryButton>
        ) : null}
        {fix.kind !== "unconfirmed" ? (
          <a href={record} className={LINK}>
            {words.record(first)}
          </a>
        ) : null}
      </div>
      {done && !done.ok ? (
        <p role="status" className="mt-3 text-[15px] leading-[1.5] text-text">
          {done.error}
        </p>
      ) : null}
    </aside>
  );
}
