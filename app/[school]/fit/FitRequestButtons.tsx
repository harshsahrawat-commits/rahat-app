"use client";

/**
 * A request's own buttons on Fit my school: Withdraw while it is still with
 * the Rahat team, and Answer when the team asked her something back. Each
 * goes through its server action (app/actions/fit.ts), then the page opens
 * again as a full page load, so the request shows where it now stands.
 */

import { useId, useState } from "react";
import { answerFitQuestion, withdrawFitRequest } from "@/app/actions/fit";
import { PrimaryButton, SecondaryButton } from "@/app/[school]/admin/ui/buttons";
import { FormMessage, TextAreaField } from "@/app/[school]/admin/ui/fields";
import { checkFitWords } from "@/lib/fit/rules";
import { FIT_MAX, FIT_WORDS as WORDS } from "@/lib/fit/words";

type Result = { ok: true } | { ok: false; error: string };

async function sent(run: () => Promise<Result>): Promise<Result> {
  try {
    return await run();
  } catch (e) {
    console.error("[fit] the request's action failed:", e);
    return { ok: false, error: WORDS.errors.failed };
  }
}

export function WithdrawButton({ school, id }: { school: string; id: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="flex flex-col gap-2">
      <div>
        <SecondaryButton
          type="button"
          busy={busy}
          onClick={async () => {
            setBusy(true);
            setError(null);
            const result = await sent(() => withdrawFitRequest({ school, id }));
            if (result.ok) return window.location.reload();
            setError(result.error);
            setBusy(false);
          }}
        >
          {busy ? WORDS.withdrawing : WORDS.withdraw}
        </SecondaryButton>
      </div>
      <FormMessage error={error} />
    </div>
  );
}

export function AnswerForm({ school, id }: { school: string; id: string }) {
  const ids = useId();
  const [words, setWords] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={async (e) => {
        e.preventDefault();
        if (busy) return;
        const checked = checkFitWords(words);
        if (!checked.ok) return setError(checked.error);
        setBusy(true);
        setError(null);
        const result = await sent(() => answerFitQuestion({ school, id, words: checked.words }));
        if (result.ok) return window.location.reload();
        setError(result.error);
        setBusy(false);
      }}
    >
      <TextAreaField
        id={`${ids}-answer`}
        label={WORDS.answerLabel}
        error={error}
        rows={3}
        maxLength={FIT_MAX}
        readOnly={busy}
        value={words}
        onChange={(e) => {
          setWords(e.target.value);
          if (error) setError(null);
        }}
      />
      <div>
        <PrimaryButton type="submit" busy={busy}>
          {busy ? WORDS.answering : WORDS.answer}
        </PrimaryButton>
      </div>
    </form>
  );
}
