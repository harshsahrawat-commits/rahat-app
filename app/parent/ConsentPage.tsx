"use client";

import { useEffect, useId, useRef, useState } from "react";
import { ChoiceGroup, FormMessage } from "@/app/[school]/admin/ui/fields";
import { SecondaryButton } from "@/app/[school]/admin/ui/buttons";
import { adultLine, answeredLine, answerStops, consentFill, consentShown, type ConsentChild, type ConsentGroup, type ConsentLanguage } from "@/lib/parent/consent";
import { parentLabel } from "@/lib/parent/details";
import { answerConsent } from "./parent-api";
import ConsentLine from "./ConsentLine";
import { useConsentLanguage } from "./useConsentLanguage";

/**
 * The page that asks a parent whether the school may keep their child's
 * record in Rahat (the owner, 22 December 2026, option A;
 * docs/parents-consent.md): what is kept, why and who can see it on the left,
 * the rest beside it, and the answer at the foot, after everything there is to
 * read.
 *
 * EVERY WORD COMES FROM THE DATABASE, buttons and errors included, so the
 * whole page is in the language picked and this file names none of them. What
 * it decides is in lib/parent/consent.ts.
 *
 * THE TWO ANSWERS LOOK THE SAME, on purpose: the law wants a real choice (the
 * Supreme Court, 20 July 2026), so neither button is the coloured one and
 * nothing is ticked beforehand. "Don't agree" asks nothing more and opens no
 * box, because it takes nothing away for good: the same page changes it back.
 *
 * IT ALWAYS OPENS AT ITS TOP, so a parent with children at two schools does
 * not land on the second school's buttons with the first one's page behind
 * them, and a page that changed while it was open says so where it is read
 * again. Whoever draws it gives a new key each time.
 */
export default function ConsentPage({
  group,
  languages,
  standing = null,
  changed = false,
  onAnswered,
  onWordsChanged,
}: {
  group: ConsentGroup;
  languages: ConsentLanguage[];
  /** The answer that stands, when the parent opened the page to change it. */
  standing?: ConsentChild["answer"];
  /** The last press was refused because the page had changed, and this is the page as it now stands. */
  changed?: boolean;
  onAnswered: (agreed: boolean) => Promise<void> | void;
  /** The page changed while it was open (its words, a name, a child off the list, a parent with a sign-in of their own): read it again and draw it afresh, with `changed`. */
  onWordsChanged: () => Promise<void> | void;
}) {
  const id = useId();
  const [current, pick] = useConsentLanguage(languages);
  const { words, language } = current;
  const [who, setWho] = useState<string | null>(group.people.length === 1 ? group.people[0]!.id : null);
  const [adult, setAdult] = useState(false);
  const [saving, setSaving] = useState<"agree" | "refuse" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const errorRef = useRef<HTMLDivElement>(null);
  const topRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    window.scrollTo(0, 0);
    topRef.current?.focus({ preventScroll: true });
  }, []);

  const names = consentFill(group, language, null);
  const person = group.people.find((p) => p.id === who) ?? null;
  // The tick is about the parent named: with nobody picked yet there is nothing to tick.
  const tick = adultLine(words, person, consentFill(group, language, who));

  function fail(message: string) {
    setError(message);
    requestAnimationFrame(() => errorRef.current?.scrollIntoView({ block: "nearest" }));
  }

  async function press(agree: boolean) {
    if (saving) return;
    const stop = answerStops({ who, agree, adult });
    if (stop || !who) return fail(words.errors[stop ?? "who"]);
    setSaving(agree ? "agree" : "refuse");
    setError(null);
    const answer = await answerConsent({
      children: group.children.map((c) => c.studentId),
      who,
      agree,
      adult,
      version: current.version,
      language,
      revision: current.revision,
      shown: consentShown(group, who),
    });
    if (answer.ok) {
      await onAnswered(agree);
      setSaving(null);
      return;
    }
    // What was ticked was for a page that is gone, so nothing of it is kept.
    if (answer.field === "changed") return onWordsChanged();
    setSaving(null);
    fail(answer.field ? words.errors[answer.field] : answer.error);
  }

  return (
    <div lang={language}>
      <div className="flex flex-col-reverse gap-6 lg:flex-row lg:items-start lg:justify-between">
        <h1 ref={topRef} tabIndex={-1} className="max-w-[34ch] font-heading font-semibold text-text text-[32px] leading-[1.2] tracking-tight focus:outline-none">
          <ConsentLine line={words.title} names={names} />
        </h1>
        {languages.length > 1 ? (
          <div role="group" aria-label={languages.map((l) => l.words.name).join(", ")} className="flex shrink-0 flex-wrap gap-2">
            {languages.map((l) => (
              <button
                key={l.language}
                type="button"
                lang={l.language}
                aria-pressed={l.language === language}
                onClick={() => pick(l.language)}
                className={`cursor-pointer rounded-md border px-4 min-h-[44px] text-[16px] focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2 ${
                  l.language === language ? "border-text bg-text text-bg" : "border-edge bg-bg text-text hover:border-muted"
                }`}
              >
                {l.words.name}
              </button>
            ))}
          </div>
        ) : null}
      </div>
      {changed ? (
        <p role="alert" className="mt-4 text-primary-hover text-[18px] font-medium">
          {words.errors.changed}
        </p>
      ) : null}
      {standing ? <p className="mt-4 text-text text-[18px] font-medium">{answeredLine(words, standing, language)}</p> : null}
      <p className="mt-4 max-w-[70ch] text-muted text-[18px] leading-[1.6]">
        <ConsentLine line={words.intro} names={names} />
      </p>

      <div className="mt-10 grid gap-x-14 gap-y-10 xl:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        <table className="w-full self-start border-collapse text-left text-[16px] leading-[1.5]">
          <thead>
            <tr className="border-b border-edge">
              {[words.columns.what, words.columns.why, words.columns.who].map((heading, i) => (
                <th key={i} scope="col" className={`py-3 pr-6 align-bottom font-medium text-muted ${i === 0 ? "w-[42%]" : ""}`}>
                  {heading}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {words.rows.map((r, i) => (
              <tr key={i} className="border-b border-border align-top">
                <th scope="row" className="py-4 pr-6 font-normal text-text">
                  <span className="block font-semibold">
                    <ConsentLine line={r.title} names={names} />
                  </span>
                  <ConsentLine line={r.what} names={names} />
                </th>
                <td className="py-4 pr-6 text-text">
                  <ConsentLine line={r.why} names={names} />
                </td>
                <td className="py-4 text-text">
                  <ConsentLine line={r.who} names={names} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="flex flex-col gap-8">
          {words.parts.map((part, i) => (
            <section key={i} aria-labelledby={`${id}-part-${i}`}>
              <h2 id={`${id}-part-${i}`} className="font-heading font-semibold text-text text-[20px] leading-[1.3]">
                <ConsentLine line={part.heading} names={names} />
              </h2>
              {part.lines.map((line, n) => (
                <p key={n} className="mt-2 text-text text-[16px] leading-[1.6]">
                  <ConsentLine line={line} names={names} />
                </p>
              ))}
              {part.more ? (
                <details className="mt-2">
                  <summary className="inline-flex min-h-[44px] cursor-pointer items-center text-text text-[16px] font-medium underline underline-offset-4 decoration-muted hover:decoration-text">
                    {part.more.label}
                  </summary>
                  <ul className="mt-1 flex list-disc flex-col gap-1 pl-5 text-text text-[16px] leading-[1.6]">
                    {part.more.lines.map((line, n) => (
                      <li key={n}>
                        <ConsentLine line={line} names={names} />
                      </li>
                    ))}
                  </ul>
                </details>
              ) : null}
            </section>
          ))}
        </div>
      </div>

      <div className="mt-12 max-w-[760px] rounded-md border border-edge bg-surface px-6 py-6">
        {group.people.length > 1 ? (
          <div className="mb-5">
            <ChoiceGroup
              name={`${id}-who`}
              legend={words.answer.which}
              options={group.people.map((p) => ({ value: p.id, label: parentLabel(p.name, p.relation) }))}
              value={who ?? ""}
              onChange={(next) => {
                // Another parent ticks for themselves.
                if (next !== who) setAdult(false);
                setWho(next);
                setError(null);
              }}
            />
          </div>
        ) : null}
        {tick ? (
          <label className="flex cursor-pointer items-start gap-3 text-text text-[18px] leading-[1.5]">
            <input
              type="checkbox"
              checked={adult}
              onChange={(e) => {
                setAdult(e.target.checked);
                setError(null);
              }}
              className="mt-1 h-5 w-5 shrink-0 accent-primary"
            />
            <span>{tick}</span>
          </label>
        ) : null}
        <div className="mt-6 grid gap-3 sm:grid-cols-2">
          <SecondaryButton onClick={() => void press(true)} busy={saving !== null} className="w-full !min-h-[52px] text-[18px]">
            {saving === "agree" ? words.answer.saving : words.answer.agree}
          </SecondaryButton>
          <SecondaryButton onClick={() => void press(false)} busy={saving !== null} className="w-full !min-h-[52px] text-[18px]">
            {saving === "refuse" ? words.answer.saving : words.answer.refuse}
          </SecondaryButton>
        </div>
        <div ref={errorRef}>
          <FormMessage error={error} />
        </div>
        <p className="mt-4 text-muted text-[15px] leading-[1.5]">{words.answer.note}</p>
      </div>
    </div>
  );
}
