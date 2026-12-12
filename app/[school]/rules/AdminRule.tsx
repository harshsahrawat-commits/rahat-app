"use client";

/**
 * One line of the rulebook as the admin reads it on School rules (audit
 * F-045): its words, who it is for (saved as soon as she picks another), the
 * words as agreed beside a correction, and "Correct", "Take out" or "Put
 * back". Each press goes to app/actions/rulebook.ts, which asks the database
 * again whether she is the school's admin; the screen sends only what she
 * typed or chose.
 */

import { useState, useTransition } from "react";
import { correctRule, setRuleFor, takeOutRule, type RulebookResult } from "@/app/actions/rulebook";
import { PrimaryButton, SecondaryButton, TextButton } from "@/app/[school]/admin/ui/buttons";
import { FormMessage, SelectField, TextAreaField } from "@/app/[school]/admin/ui/fields";
import type { RuleFor, RuleLineView } from "@/lib/rulebook/view";
import { RULEBOOK_MAX, RULEBOOK_WORDS as W } from "@/lib/rulebook/words";

export default function AdminRule({ school, line, choices }: { school: string; line: RuleLineView; choices: readonly { value: RuleFor; label: string }[] }) {
  const [editing, setEditing] = useState(false);
  const [words, setWords] = useState(line.words);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const run = (act: () => Promise<RulebookResult>, after?: () => void) =>
    start(async () => {
      setError(null);
      const done = await act();
      if (done.ok) after?.();
      else setError(done.error);
    });
  // A line for someone the lists no longer hold keeps its own value, so the select shows it, named as it was (a
  // retired kind keeps its name), until she picks another.
  const options = choices.some((c) => c.value === line.forWho) ? choices : [...choices, { value: line.forWho, label: line.forName ?? W.unknownWho }];

  return (
    <li className={`rounded-xl border border-border p-5 ${line.takenOut ? "bg-surface/50" : "bg-surface"}`}>
      {editing ? (
        <>
          <TextAreaField
            id={`rule-words-${line.id}`}
            label={W.wordsLabel}
            value={words}
            maxLength={RULEBOOK_MAX}
            rows={3}
            onChange={(e) => setWords(e.target.value)}
            disabled={pending}
            width="w-full"
          />
          <div className="mt-3 flex flex-wrap gap-3">
            <PrimaryButton busy={pending} onClick={() => run(() => correctRule({ school, id: line.id, words }), () => setEditing(false))}>
              {pending ? W.saving : W.save}
            </PrimaryButton>
            <SecondaryButton
              disabled={pending}
              onClick={() => {
                setWords(line.words);
                setError(null);
                setEditing(false);
              }}
            >
              {W.cancel}
            </SecondaryButton>
          </div>
        </>
      ) : (
        <p className={`whitespace-pre-line text-[18px] leading-[1.55] ${line.takenOut ? "text-muted" : "text-text"}`}>{line.words}</p>
      )}
      {line.applied ? <p className="mt-2 whitespace-pre-line text-[15px] leading-[1.5] text-muted">{W.appliedLine(line.applied)}</p> : null}
      {line.takenOut ? <p className="mt-2 text-[15px] leading-[1.5] text-muted">{line.takenOut}</p> : null}
      <div className="mt-4 flex flex-wrap items-end gap-x-6 gap-y-3">
        <SelectField
          id={`rule-for-${line.id}`}
          label={W.forLabel}
          value={line.forWho}
          onChange={(e) => run(() => setRuleFor({ school, id: line.id, forWho: e.target.value }))}
          disabled={pending}
        >
          {options.map((c) => (
            <option key={c.value} value={c.value}>
              {c.label}
            </option>
          ))}
        </SelectField>
        {editing ? null : (
          <div className="flex flex-wrap gap-3 pb-0.5">
            <TextButton disabled={pending} onClick={() => setEditing(true)}>
              {W.correct}
            </TextButton>
            <TextButton busy={pending} onClick={() => run(() => takeOutRule({ school, id: line.id, out: line.takenOut === null }))}>
              {line.takenOut ? W.putBack : W.takeOut}
            </TextButton>
          </div>
        )}
      </div>
      <FormMessage error={error} />
    </li>
  );
}
