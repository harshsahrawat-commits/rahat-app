"use client";

/**
 * One child's progress card for a term (audit F-162; Harsh, 22 December
 * 2026: "Mrs Das (UKG-A) opens Aarav's progress card, marks a level in each
 * area, writes a remark"). Each of the six areas is a heading with a Level
 * (Beginner, Progressing or Proficient, NCERT's Stream, Mountain and Sky
 * beside each) and an optional Remark. Save writes the card; she can come back
 * and change it until she shares the term's cards, and then it is shown as it
 * was, never changed (the database refuses too, progress_card_shared).
 *
 * The page gives this a key per child and term, so a new child starts with
 * their own card. Saving keeps the keyboard where it is (busy, #121).
 */

import { useState, useTransition } from "react";
import { saveProgressCard } from "@/app/actions/progress-card";
import { PrimaryButton } from "@/app/[school]/admin/ui/buttons";
import { ChoiceGroup, FormMessage, TextAreaField } from "@/app/[school]/admin/ui/fields";
import { useRefreshPage } from "@/components/app/use-refresh-page";
import { AREA_REMARK_MAX, PROGRESS_AREAS, PROGRESS_LEVELS, levelInWords, type ProgressAreas } from "@/lib/progress-card/areas";
import { PROGRESS_CARD_COPY as COPY } from "./copy";

type Values = Record<string, { level: string; remark: string }>;

const NONE = "";

const OPTIONS = [
  { value: NONE, label: COPY.noLevel },
  ...PROGRESS_LEVELS.map((l) => ({ value: l.key, label: l.name, description: l.ncert })),
];

function valuesOf(areas: ProgressAreas): Values {
  return Object.fromEntries(PROGRESS_AREAS.map(({ key }) => [key, { level: areas[key]?.level ?? NONE, remark: areas[key]?.remark ?? "" }]));
}

export default function CardForm({
  school,
  studentId,
  termId,
  areas,
  shared,
}: {
  school: string;
  studentId: string;
  termId: string;
  areas: ProgressAreas;
  /** "Shared with the family on …" once shared, when the card is shown and not changed. */
  shared: string | null;
}) {
  const refresh = useRefreshPage();
  const [saved, setSaved] = useState<Values>(() => valuesOf(areas));
  const [values, setValues] = useState<Values>(saved);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const changed = PROGRESS_AREAS.some(({ key }) => values[key]!.level !== saved[key]!.level || values[key]!.remark.trim() !== saved[key]!.remark.trim());

  function set(key: string, part: Partial<Values[string]>) {
    setDone(null);
    setValues((v) => ({ ...v, [key]: { ...v[key]!, ...part } }));
  }

  function save() {
    if (pending || !changed) return;
    setError(null);
    setDone(null);
    startTransition(async () => {
      const result = await saveProgressCard(school, {
        studentId,
        termId,
        areas: Object.fromEntries(PROGRESS_AREAS.map(({ key }) => [key, { level: values[key]!.level || null, remark: values[key]!.remark }])),
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setSaved(values);
      setDone(COPY.saved);
      refresh();
    });
  }

  if (shared) {
    return (
      <div className="mt-3">
        <p className="text-[15px] leading-[1.5] text-muted">{shared}</p>
        <dl className="mt-4 flex flex-col gap-5">
          {PROGRESS_AREAS.map(({ key, name }) => {
            const a = areas[key];
            return (
              <div key={key}>
                <dt className="text-[17px] font-semibold text-text">{name}</dt>
                <dd className={`mt-1 text-[16px] leading-[1.5] ${a ? "text-text" : "text-muted"}`}>{a ? levelInWords(a.level) : COPY.noLevel}</dd>
                {a?.remark ? <dd className="mt-1 whitespace-pre-line text-[16px] leading-[1.5] text-text">{a.remark}</dd> : null}
              </div>
            );
          })}
        </dl>
      </div>
    );
  }

  return (
    <form
      className="mt-3 flex flex-col gap-6"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <p className="text-[15px] leading-[1.5] text-muted">{COPY.levelLegend}</p>
      {PROGRESS_AREAS.map(({ key, name }) => (
        <section key={key} aria-labelledby={`area-${key}`} className="rounded-md border border-border bg-bg p-4">
          <h3 id={`area-${key}`} className="text-[17px] font-semibold text-text">
            {name}
          </h3>
          <div className="mt-3 flex flex-col gap-4">
            <ChoiceGroup
              name={`level-${key}`}
              legend={COPY.level}
              options={OPTIONS}
              value={values[key]!.level}
              onChange={(level) => set(key, { level })}
              readOnly={pending}
            />
            <TextAreaField
              id={`remark-${key}`}
              label={COPY.remark}
              hint={COPY.remarkHint}
              value={values[key]!.remark}
              rows={2}
              maxLength={AREA_REMARK_MAX}
              onChange={(e) => set(key, { remark: e.target.value })}
            />
          </div>
        </section>
      ))}
      <div className="flex flex-wrap items-center gap-4">
        <PrimaryButton type="submit" busy={pending} disabled={!pending && !changed}>
          {pending ? COPY.saving : COPY.save}
        </PrimaryButton>
        <FormMessage error={error} done={done} />
      </div>
    </form>
  );
}
