"use client";

/**
 * Taking a notice back, for its sender (Q4, the owner, 29 October 2026): a
 * notice is never edited. "Withdraw" takes it out of every list; "Withdraw &
 * edit" does the same and opens "Write a notice" filled in from it, to
 * be sent again as a new notice. Each asks once, in plain words, before
 * anything happens (the two-step of ../../admin/ui/buttons.tsx), and the page
 * then loads afresh.
 *
 * "Withdraw & edit" is offered only while the sender may still write to the
 * same families (mayWriteAgain() in ../read.ts, #1683); otherwise the notice
 * is withdrawn only.
 *
 * A notice taken over from a colleague who left (L7a) is withdrawn only: it
 * is not the holder's to write again, and once withdrawn it is no longer
 * theirs to open, so the page they land on is Notices.
 *
 * It builds its own words from the school's terms: the page's words hold
 * functions, and a function can't travel from the server to the browser.
 */

import { useState, useTransition } from "react";
import { withdrawNotice } from "@/app/actions/notices";
import { noticesCopy } from "@/lib/notices/compose";
import type { Terms } from "@/lib/terms";
import { ConfirmRemove } from "../../admin/ui/buttons";

export default function WithdrawNotice({ school, noticeId, terms, takenOver = false, rewritable }: { school: string; noticeId: string; terms: Terms; takenOver?: boolean; rewritable: boolean }) {
  const copy = noticesCopy(terms).page;
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [asking, setAsking] = useState<"withdraw" | "correct" | null>(null);

  function withdraw(then: "stay" | "correct") {
    startTransition(async () => {
      const result = await withdrawNotice(school, noticeId);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      window.location.assign(
        then === "correct"
          ? `/${school}/notices/new?from=${encodeURIComponent(noticeId)}`
          : takenOver
            ? `/${school}/notices`
            : `/${school}/notices/${encodeURIComponent(noticeId)}`,
      );
    });
  }

  return (
    <div className="flex flex-col gap-2">
      {asking !== "correct" ? (
        <ConfirmRemove
          label={copy.withdraw}
          ariaLabel={copy.withdraw}
          question={copy.withdrawAsk}
          confirmLabel={copy.withdrawConfirm}
          pendingLabel={copy.withdrawing}
          cancelLabel={copy.keep}
          pending={pending}
          error={asking === "withdraw" ? error : null}
          onConfirm={() => {
            setAsking("withdraw");
            withdraw("stay");
          }}
          onCancel={() => setError(null)}
        />
      ) : null}
      {asking !== "withdraw" && !takenOver && rewritable ? (
        <ConfirmRemove
          label={copy.correct}
          ariaLabel={copy.correct}
          question={copy.correctAsk}
          confirmLabel={copy.correctConfirm}
          pendingLabel={copy.withdrawing}
          cancelLabel={copy.keep}
          pending={pending}
          error={asking === "correct" ? error : null}
          onConfirm={() => {
            setAsking("correct");
            withdraw("correct");
          }}
          onCancel={() => setError(null)}
        />
      ) : null}
    </div>
  );
}
