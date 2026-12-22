"use client";

/**
 * A request's own buttons on Fit my school: Withdraw while it is still with
 * the Rahat team, and Answer when the team asked her something back. Each
 * goes through its server action (app/actions/fit.ts), then only what the
 * server drew is drawn again (useRefreshPage, which nudges the redraw Next.js
 * 15.5 can miss, #252), so the request shows where it now stands and words
 * typed elsewhere on the page stay. Also
 * PrepareReading, which has Rahat read a request the team asked it to
 * prepare, since a reading runs under her own sign-in, never the team's.
 */

import { useEffect, useId, useRef, useState } from "react";
import { answerFitQuestion, readFitRequest, withdrawFitRequest } from "@/app/actions/fit";
import { PrimaryButton, SecondaryButton } from "@/app/[school]/admin/ui/buttons";
import { FormMessage, TextAreaField } from "@/app/[school]/admin/ui/fields";
import { checkFitWords } from "@/lib/fit/rules";
import { FIT_MAX, FIT_WORDS as WORDS } from "@/lib/fit/words";
import { useRefreshPage } from "@/components/app/use-refresh-page";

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
  const refresh = useRefreshPage();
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
            // Only what the server drew is drawn again, so words typed elsewhere on the page stay.
            if (result.ok) return refresh();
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
  const refresh = useRefreshPage();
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
        if (result.ok) return refresh();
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

/**
 * A request the Rahat team asked Rahat to prepare: Rahat reads it again with
 * the team's words as soon as she opens the page, then what the server drew
 * is drawn again if the request changed, so words she is typing meanwhile in
 * the box or an answer stay. Once for each change of the request (the page
 * keys it by the request's last change), so a reading that keeps nothing is
 * not tried in a loop, while one refused because the team changed its words
 * meanwhile is followed by a reading of the new words (#1709); a reading that
 * breaks off hands the request back to the team.
 */
export function PrepareReading({ school, id }: { school: string; id: string }) {
  const refresh = useRefreshPage();
  const started = useRef(false);
  const [reading, setReading] = useState(true);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void readFitRequest({ school, id })
      .then((result) => {
        if (result.ok && result.read) refresh();
        setReading(false);
      })
      .catch((e: unknown) => {
        console.error("[fit] preparing the request failed:", e);
        setReading(false);
      });
  }, [school, id, refresh]);
  if (!reading) return null;
  return (
    <p role="status" className="text-[15px] text-muted">
      {WORDS.preparing}
    </p>
  );
}
