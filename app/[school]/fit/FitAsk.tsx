"use client";

/**
 * The box on Fit my school (docs/fit-my-school.md): the admin's request in
 * her own words, sent with one press, then read by Rahat at once. Each Send
 * carries a key, new whenever the words change, so a double press writes one
 * request (send_fit_request()). Once it is sent the box empties and says Rahat
 * is reading it; when the reading has answered, only what the server drew is
 * drawn again (useRefreshPage, which nudges the redraw Next.js 15.5 can miss,
 * #252), so the request shows where it stands.
 */

import { useId, useState } from "react";
import { readFitRequest, sendFitRequest } from "@/app/actions/fit";
import { PrimaryButton } from "@/app/[school]/admin/ui/buttons";
import { FormMessage, TextAreaField } from "@/app/[school]/admin/ui/fields";
import { checkFitWords } from "@/lib/fit/rules";
import { FIT_MAX, FIT_WORDS as WORDS } from "@/lib/fit/words";
import { useRefreshPage } from "@/components/app/use-refresh-page";

export default function FitAsk({ school }: { school: string }) {
  const refresh = useRefreshPage();
  const id = useId();
  const [key, setKey] = useState(() => crypto.randomUUID());
  const [words, setWords] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [stage, setStage] = useState<"idle" | "sending" | "reading">("idle");

  async function submit() {
    if (stage !== "idle") return;
    const checked = checkFitWords(words);
    if (!checked.ok) {
      setError(checked.error);
      return;
    }
    setStage("sending");
    setError(null);
    let sent: Awaited<ReturnType<typeof sendFitRequest>>;
    try {
      sent = await sendFitRequest({ school, words: checked.words, key });
    } catch (e) {
      // A server action whose request never came back throws: the box must not stay on "Sending…".
      console.error("[fit] send failed:", e);
      sent = { ok: false, error: WORDS.errors.failed };
    }
    if (!sent.ok) {
      setError(sent.error);
      setStage("idle");
      return;
    }
    setStage("reading");
    // Whatever the reading answers, the request is kept: the page shows where it stands.
    await readFitRequest({ school, id: sent.id }).catch((e: unknown) => console.error("[fit] reading failed:", e));
    // The box is ready for the next request, and only what the server drew is drawn again,
    // so an answer she is typing to the team's question on another request stays.
    setWords("");
    setKey(crypto.randomUUID());
    setStage("idle");
    refresh();
  }

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <TextAreaField
        id={`${id}-words`}
        label={WORDS.label}
        hint={WORDS.hint}
        error={error}
        rows={5}
        maxLength={FIT_MAX}
        readOnly={stage !== "idle"}
        value={words}
        onChange={(e) => {
          setWords(e.target.value);
          // Changed words are a new request: a Send saved but whose answer was lost must not swallow them as a repeat.
          setKey(crypto.randomUUID());
          if (error) setError(null);
        }}
      />
      <div>
        <PrimaryButton type="submit" busy={stage !== "idle"}>
          {stage === "sending" ? WORDS.sending : WORDS.send}
        </PrimaryButton>
      </div>
      {stage === "reading" ? (
        <p role="status" className="text-[15px] text-muted">
          {WORDS.reading}
        </p>
      ) : (
        <FormMessage />
      )}
    </form>
  );
}
