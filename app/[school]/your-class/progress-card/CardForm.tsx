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
 * their own card. Saving keeps the keyboard where it is (busy, #121). Each
 * save sends when the card was last saved as the page read it (seen), and
 * carries on from the moment its own save answers; if someone saved the card
 * in between, the save is refused (progress_card_stale) and the form offers
 * to open the card again, so nobody's areas are wiped unseen.
 *
 * Changes not saved yet are never let go without a word (review of #2023):
 * beside Save it says they aren't saved, Share asks her to save first
 * (unsaved.ts), and leaving the page asks first. The page's own links (another
 * child, a term, Your Class) load a page, where the browser asks before it
 * goes; a link that would move inside Rahat without loading one (the side
 * menu) loads its page instead while there are changes, so the browser asks
 * then too.
 */

import { useEffect, useState, useTransition } from "react";
import { saveProgressCard } from "@/app/actions/progress-card";
import { PrimaryButton } from "@/app/[school]/admin/ui/buttons";
import { ChoiceGroup, FormMessage, TextAreaField } from "@/app/[school]/admin/ui/fields";
import { useRefreshPage } from "@/components/app/use-refresh-page";
import { AREA_REMARK_MAX, PROGRESS_AREAS, PROGRESS_LEVELS, levelInWords, type ProgressAreas } from "@/lib/progress-card/areas";
import { PROGRESS_CARD_COPY as COPY } from "./copy";
import { loadInstead, setUnsavedCard } from "./unsaved";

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
  childName,
  termId,
  areas,
  seen,
  reopen,
  shared,
}: {
  school: string;
  studentId: string;
  /** The child's name, for Share's "Save Aarav's card first". */
  childName: string;
  termId: string;
  areas: ProgressAreas;
  /** When the card was last saved, as the database wrote it, or null for no card yet. */
  seen: string | null;
  /** This card's address, to open it again as it now stands. */
  reopen: string;
  /** "Shared with the family on …" once shared, when the card is shown and not changed. */
  shared: string | null;
}) {
  const refresh = useRefreshPage();
  const [saved, setSaved] = useState<Values>(() => valuesOf(areas));
  const [values, setValues] = useState<Values>(saved);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState<string | null>(seen);
  const [stale, setStale] = useState(false);

  const changed = PROGRESS_AREAS.some(({ key }) => values[key]!.level !== saved[key]!.level || values[key]!.remark.trim() !== saved[key]!.remark.trim());

  // While there are changes not saved yet, Share asks to save first, and leaving the page asks first.
  useEffect(() => {
    if (!changed) return;
    setUnsavedCard(childName);
    const hold = (e: BeforeUnloadEvent) => e.preventDefault();
    const viaLoad = (e: MouseEvent) => {
      const to = loadInstead(e, window.location);
      if (!to) return;
      e.preventDefault();
      window.location.assign(to);
    };
    window.addEventListener("beforeunload", hold);
    // Before Rahat's own handling of the press, which moves inside the page and asks nothing.
    document.addEventListener("click", viaLoad, true);
    return () => {
      setUnsavedCard(null);
      window.removeEventListener("beforeunload", hold);
      document.removeEventListener("click", viaLoad, true);
    };
  }, [changed, childName]);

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
        seen: savedAt,
      });
      if (!result.ok) {
        setError(result.error);
        setStale(result.stale === true);
        return;
      }
      setSavedAt(result.savedAt);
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
        {changed && !pending && !error ? <p className="text-[15px] text-muted">{COPY.notSaved}</p> : null}
        {stale ? (
          // A plain link loads the card afresh, as the page reads it now (#252).
          <a href={reopen} className="text-[15px] font-medium text-primary underline-offset-4 hover:underline">
            {COPY.reopen}
          </a>
        ) : null}
      </div>
    </form>
  );
}
