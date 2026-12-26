"use client";

/**
 * The Rahat team's form to release a new update in Rahat to one school
 * (Harsh's answer F-285; docs/adapting-plan.md, section 5.8, row F3): a
 * title, what's new, Full version or Beta, and who reads it, Everyone already
 * chosen. Goes through app/actions/rahat-updates.ts, which asks the database
 * again whether the person is on the team. The press's own key travels with
 * it, so a press repeated after a dropped answer makes one update, not two,
 * and one corrected first makes its own (lib/updates/release.ts).
 */

import { useRef, useState } from "react";
import { releaseRahatUpdate } from "@/app/actions/rahat-updates";
import { PrimaryButton } from "@/app/[school]/admin/ui/buttons";
import { ChoiceGroup, FormMessage, TextAreaField, TextField, WIDTH } from "@/app/[school]/admin/ui/fields";
import { AUDIENCES, RELEASES, TEAM_UPDATES_WORDS, UPDATE_TITLE_MAX, UPDATE_WORDS_MAX, type Audience, type Release } from "@/lib/updates/words";
import { releaseTry, type ReleaseField, type ReleaseTry } from "@/lib/updates/release";
import { useCaseAction } from "../useCaseAction";

const w = TEAM_UPDATES_WORDS;

export function ReleaseForm({ schoolId }: { schoolId: string }) {
  const [title, setTitle] = useState("");
  const [words, setWords] = useState("");
  const [release, setRelease] = useState<Release | "">("");
  const [forWhom, setForWhom] = useState<Audience>("everyone");
  const pressed = useRef<ReleaseTry | null>(null);
  const { pending, at, rest, done, run } = useCaseAction<ReleaseField>();
  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (pending) return;
        const typed = { schoolId, title, words, release, forWhom };
        pressed.current = releaseTry(pressed.current, typed);
        const key = pressed.current.key;
        run(() => releaseRahatUpdate({ ...typed, key }), {
          doneMessage: w.form.sent,
          onDone: () => {
            setTitle("");
            setWords("");
            setRelease("");
            setForWhom("everyone");
            pressed.current = null;
          },
        });
      }}
      className="space-y-5"
    >
      <TextField
        id="update-title"
        label={w.form.title}
        hint={w.form.titleHint}
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        maxLength={UPDATE_TITLE_MAX}
        error={at("title")}
        disabled={pending}
        width={WIDTH.wide}
      />
      <TextAreaField
        id="update-words"
        label={w.form.words}
        hint={w.form.wordsHint}
        value={words}
        onChange={(e) => setWords(e.target.value)}
        maxLength={UPDATE_WORDS_MAX}
        rows={6}
        error={at("words")}
        disabled={pending}
      />
      <ChoiceGroup
        name="update-release"
        legend={w.form.release}
        options={RELEASES.map((v) => ({ value: v, label: w.releases[v] }))}
        value={release}
        onChange={(v) => setRelease(v as Release)}
        readOnly={pending}
      >
        {at("release") ? (
          <p role="alert" className="mt-2 text-[15px] text-primary-hover">
            {at("release")}
          </p>
        ) : null}
      </ChoiceGroup>
      <ChoiceGroup
        name="update-for"
        legend={w.form.for}
        options={AUDIENCES.map((v) => ({ value: v, label: w.audiences[v] }))}
        value={forWhom}
        onChange={(v) => setForWhom(v as Audience)}
        readOnly={pending}
      >
        {at("forWhom") ? (
          <p role="alert" className="mt-2 text-[15px] text-primary-hover">
            {at("forWhom")}
          </p>
        ) : null}
      </ChoiceGroup>
      <div className="flex flex-wrap items-center gap-4">
        <PrimaryButton type="submit" busy={pending}>
          {pending ? w.form.sending : w.form.send}
        </PrimaryButton>
        <FormMessage error={rest} done={done} />
      </div>
    </form>
  );
}
