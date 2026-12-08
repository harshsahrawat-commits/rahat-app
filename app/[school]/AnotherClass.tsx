"use client";

/**
 * "Take attendance for another class" on a teacher's home page: the classes
 * whose register the person takes today, as the database answers (audit
 * F-046, F-266; lib/attendance/takers.ts), such as 8-B for the teacher its
 * Class teacher named for the day. Choosing a class opens its register.
 *
 * Its first group, "Recent", holds the Sections whose register the person
 * opened last (habits, capability 4; lib/habits/recent.ts), a copy: every
 * Section stays in its place in the school's order below. It opens on the
 * Section the person chose here last, shown as chosen; "Choose a class" at
 * the top clears it in one step (lib/habits/choices.ts).
 *
 * Once the person's own month has switched the pre-fill by habit on, on a
 * weekday when they usually take another Section's register it opens on that
 * Section instead, with one line saying why and "Put it back" beside it
 * (lib/habits/guesses.ts); the line goes once they choose another.
 */

import { useRouter } from "next/navigation";
import { useState } from "react";
import { PrimaryButton } from "@/app/[school]/admin/ui/buttons";
import PutItBack from "@/components/app/PutItBack";
import { sendChoice } from "@/lib/habits/remember";

export type ClassChoice = { id: string; label: string; group: string };

type Words = { label: string; choose: string; recent: string; open: string };

/** Where the person's choice here is kept: the school and the control's name. */
type Remember = { schoolId: string; control: string };

/** The Section chosen by the day: its id, the change Rahat made, its line and the button's name. */
export type ClassGuess = { sectionId: string; change: string; line: string; label: string };

export default function AnotherClass({
  slug,
  choices,
  recent = [],
  last = null,
  guess = null,
  remember,
  words,
}: {
  slug: string;
  choices: ClassChoice[];
  recent?: ClassChoice[];
  /** The Section the person chose here last, when it is still offered. */
  last?: string | null;
  /** The Section chosen by the day, when it is not the last choice. */
  guess?: ClassGuess | null;
  remember?: Remember;
  words: Words;
}) {
  const router = useRouter();
  const [sectionId, setSectionId] = useState(guess?.sectionId ?? last ?? "");
  const [pending, setPending] = useState(false);
  const [guessed, setGuessed] = useState(guess !== null);

  // The school's Classes in their order, each with its Sections.
  const groups: { name: string; choices: ClassChoice[] }[] = [];
  for (const c of choices) {
    const last = groups[groups.length - 1];
    if (last && last.name === c.group) last.choices.push(c);
    else groups.push({ name: c.group, choices: [c] });
  }

  return (
    <>
      <form
        className="mt-4 flex flex-wrap items-end gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (!sectionId || pending) return;
          setPending(true);
          if (remember && sectionId !== last) sendChoice(remember.schoolId, remember.control, sectionId);
          router.push(`/${slug}/sections/${sectionId}/attendance`);
        }}
      >
        <div className="flex flex-col gap-1.5">
          <label htmlFor="another-class" className="text-[15px] font-medium text-text">
            {words.label}
          </label>
          <select
            id="another-class"
            value={sectionId}
            onChange={(e) => setSectionId(e.target.value)}
            className="min-h-[44px] min-w-[14rem] rounded-md border border-edge bg-bg px-3 text-[18px] text-text focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2"
          >
            <option value="">{words.choose}</option>
            {recent.length > 0 ? (
              <optgroup label={words.recent}>
                {recent.map((c) => (
                  <option key={`recent-${c.id}`} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </optgroup>
            ) : null}
            {groups.map((g) => (
              <optgroup key={g.name} label={g.name}>
                {g.choices.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </div>
        <PrimaryButton type="submit" busy={pending || !sectionId}>
          {words.open}
        </PrimaryButton>
      </form>
      {guess && guessed && sectionId === guess.sectionId ? (
        <PutItBack
          className="mt-2"
          change={guess.change}
          line={guess.line}
          label={guess.label}
          onPutBack={() => {
            setGuessed(false);
            setSectionId(last ?? "");
          }}
        />
      ) : null}
    </>
  );
}
