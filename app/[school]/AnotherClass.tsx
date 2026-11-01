"use client";

/**
 * "Take attendance for another class" on a teacher's home page: any teacher
 * can take any class's attendance (the owner's decision, 1 October 2026),
 * such as the teacher who has 8-B in the first period when 8-B's Class
 * teacher is away. Choosing a class opens its register.
 *
 * Its first group, "Recent", holds the Sections whose register the person
 * opened last (habits, capability 4; lib/habits/recent.ts), a copy: every
 * Section stays in its place in the school's order below.
 */

import { useRouter } from "next/navigation";
import { useState } from "react";
import { PrimaryButton } from "@/app/[school]/admin/ui/buttons";

export type ClassChoice = { id: string; label: string; group: string };

type Words = { label: string; choose: string; recent: string; open: string };

export default function AnotherClass({
  slug,
  choices,
  recent = [],
  words,
}: {
  slug: string;
  choices: ClassChoice[];
  recent?: ClassChoice[];
  words: Words;
}) {
  const router = useRouter();
  const [sectionId, setSectionId] = useState("");
  const [pending, setPending] = useState(false);

  // The school's Classes in their order, each with its Sections.
  const groups: { name: string; choices: ClassChoice[] }[] = [];
  for (const c of choices) {
    const last = groups[groups.length - 1];
    if (last && last.name === c.group) last.choices.push(c);
    else groups.push({ name: c.group, choices: [c] });
  }

  return (
    <form
      className="mt-4 flex flex-wrap items-end gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (!sectionId || pending) return;
        setPending(true);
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
  );
}
