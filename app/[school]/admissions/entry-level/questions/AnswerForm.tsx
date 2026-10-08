"use client";

/**
 * Answering one family's question (docs/admissions.md, step 18), for
 * whoever admits children: the answer, then asked once more, because it is
 * emailed as written and can't be changed. The save lives here, so its hook
 * keeps waking a redraw Next.js 15.5 leaves stuck (useSetupAction, #252).
 */

import { useState } from "react";
import { PrimaryButton, TextButton } from "@/app/[school]/admin/ui/buttons";
import { FormMessage, TextAreaField, WIDTH } from "@/app/[school]/admin/ui/fields";
import { useSetupAction } from "@/app/[school]/admin/ui/useSetupAction";
import { answerQuestion } from "@/app/actions/admission-questions";
import type { Terms } from "@/lib/terms";
import { questionsCopy } from "./copy";

export default function AnswerForm({ school, questionId, terms }: { school: string; questionId: string; terms: Terms }) {
  const words = questionsCopy(terms).card;
  const action = useSetupAction();
  const [answer, setAnswer] = useState("");
  const [asking, setAsking] = useState(false);

  return (
    <div className="flex flex-col items-start gap-3">
      <TextAreaField
        id={`answer-${questionId}`}
        label={words.answerLabel}
        hint={words.answerHint}
        value={answer}
        onChange={(e) => setAnswer(e.target.value.slice(0, 2000))}
        rows={4}
        width={WIDTH.wide}
      />
      {!asking ? (
        <PrimaryButton type="button" disabled={answer.trim().length === 0} onClick={() => setAsking(true)}>
          {words.send}
        </PrimaryButton>
      ) : (
        <div className="flex flex-col items-start gap-3 rounded-lg border border-edge bg-bg p-4">
          <p className="text-[18px] text-text">{words.ask}</p>
          <div className="flex flex-wrap items-center gap-3">
            <PrimaryButton
              type="button"
              busy={action.pending}
              onClick={() =>
                action.run(() => answerQuestion(school, questionId, answer), {
                  doneMessage: (r) => words.done(r.emailed),
                  onDone: () => setAsking(false),
                })
              }
            >
              {words.yes}
            </PrimaryButton>
            <TextButton type="button" onClick={() => setAsking(false)}>
              {words.cancel}
            </TextButton>
          </div>
        </div>
      )}
      <FormMessage error={action.error} done={action.done} />
    </div>
  );
}
