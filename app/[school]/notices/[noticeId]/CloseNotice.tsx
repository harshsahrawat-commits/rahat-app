"use client";

/**
 * Closing a family's overdue deadline item, for its sender (should-have a46;
 * lib/notices/closing.ts): once its deadline has passed, "Close" stops asking
 * the families who haven't done it, and keeps its words and the answers
 * already in. Asked once in plain words before anything happens, then the
 * page loads afresh saying who closed it and when.
 */

import { useState, useTransition } from "react";
import { closeNotice } from "@/app/actions/notices";
import { CLOSE_WORDS } from "@/lib/notices/closing";
import { PrimaryButton, SecondaryButton } from "../../admin/ui/buttons";
import { FormMessage } from "../../admin/ui/fields";

export default function CloseNotice({ school, noticeId, left }: { school: string; noticeId: string; left: number }) {
  const [asking, setAsking] = useState(false);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function close() {
    startTransition(async () => {
      setError(null);
      const result = await closeNotice(school, noticeId);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      // A plain page load: a router refresh could stall (#252).
      window.location.assign(`/${school}/notices/${encodeURIComponent(noticeId)}`);
    });
  }

  if (!asking) {
    return (
      <div className="space-y-2">
        <SecondaryButton type="button" onClick={() => setAsking(true)}>
          {CLOSE_WORDS.button}
        </SecondaryButton>
        <p className="text-[15px] leading-[1.5] text-muted">{CLOSE_WORDS.hint}</p>
      </div>
    );
  }
  return (
    <div role="group" aria-labelledby="close-ask" className="flex flex-col gap-3 rounded-md border border-edge bg-bg p-3 sm:p-4">
      <p id="close-ask" className="text-[15px] leading-[1.5] text-text">
        {CLOSE_WORDS.ask(left)}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <SecondaryButton
          type="button"
          busy={pending}
          onClick={() => {
            if (pending) return;
            setAsking(false);
            setError(null);
          }}
        >
          {CLOSE_WORDS.keep}
        </SecondaryButton>
        <PrimaryButton type="button" busy={pending} onClick={close}>
          {pending ? CLOSE_WORDS.closing : CLOSE_WORDS.confirm}
        </PrimaryButton>
      </div>
      <FormMessage error={error} />
    </div>
  );
}
