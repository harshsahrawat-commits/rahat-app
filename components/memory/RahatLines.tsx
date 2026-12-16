"use client";

/**
 * Two parts of a child's memory page (the owner, 14 December 2026):
 * "What colleagues know", Rahat's lines repeating notes for the record, each
 * naming its note, with Wrong (hidden for everyone); and "What the numbers
 * show", pattern lines from the nightly checks, each naming the records
 * behind it, with Not useful (hidden for this person). Each line carries the
 * "Rahat" tag, since Rahat wrote it. The page hands in only what the
 * database let this reader read (lib/memory/child-page-lines.ts). A pattern
 * line the family was told about says who told them and when, and one Rahat
 * sent on its own carries "Shouldn't have gone" for the child's Class teacher
 * and the admin, as a note does. Once that
 * line ends, or this reader hides it, what the family read stays below under
 * "Told the family" for the family's 30 days, so the mark is still in reach.
 */

import { useState, useTransition } from "react";
import { showsShouldntHaveGone } from "@/lib/memory/shouldnt-have-gone";
import { useRedrawNudge } from "@/app/[school]/admin/ui/useRedrawNudge";
import { ConfirmRemove, TextButton } from "@/app/[school]/admin/ui/buttons";
import { FormMessage } from "@/app/[school]/admin/ui/fields";
import { hidePatternForMe, markPatternToldShouldNotHaveGone, markRahatLineWrong } from "@/app/actions/memory-page";
import {
  RAHAT_LINES_COPY as COPY,
  patternToldLine,
  patternWrongLine,
  type PatternTold,
  type PatternView,
  type RahatLineView,
  type ToldView,
} from "@/lib/memory/child-page-lines";

/** marksWrong: this reader may mark what Rahat told the family "shouldn't have gone" (may_mark_telling_wrong(): the child's Class teacher or the admin). */
type Props = { slug: string; first: string; lines: RahatLineView[]; patterns: PatternView[]; told?: ToldView[]; marksWrong: boolean };

function RahatTag() {
  return (
    <span className="inline-flex items-center rounded-[6px] border border-primary px-2 text-[15px] font-semibold leading-[1.5] text-primary">
      {COPY.rahat}
    </span>
  );
}

/** Under a pattern line the family was told about: who told them and when, and "Shouldn't have gone" on Rahat's own send. */
function Told({ slug, told, marksWrong }: { slug: string; told: PatternTold; marksWrong: boolean }) {
  const [pending, startTransition] = useTransition();
  const [answered, setAnswered] = useState(false);
  const [wrongAt, setWrongAt] = useState(told.wrongAt);
  const [error, setError] = useState<string | null>(null);
  useRedrawNudge(pending, answered);
  const shown = { ...told, wrongAt };
  return (
    <>
      <p className="mt-1 text-[15px] leading-[1.5] text-muted">
        {patternToldLine(shown)}
        {wrongAt ? ` ${patternWrongLine(shown)}` : null}
      </p>
      {showsShouldntHaveGone(shown, marksWrong) ? (
        <div className="-ml-1 mt-1">
          <ConfirmRemove
            label={COPY.wrongTold}
            ariaLabel={COPY.wrongToldAria}
            question={COPY.wrongToldQuestion}
            confirmLabel={COPY.wrongToldConfirm}
            pendingLabel={COPY.wrongTolding}
            cancelLabel={COPY.cancel}
            pending={pending}
            onConfirm={() => {
              setError(null);
              setAnswered(false);
              startTransition(async () => {
                const result = await markPatternToldShouldNotHaveGone(slug, told.tellingId);
                setAnswered(true);
                if (!result.ok) setError(result.error);
                else setWrongAt(new Date().toISOString());
              });
            }}
          />
        </div>
      ) : null}
      <FormMessage error={error} />
    </>
  );
}

function Line({
  text,
  under,
  href,
  button,
  done,
  act,
  children,
}: {
  text: string;
  under: string;
  href?: string;
  button: string;
  done: string;
  act: () => Promise<{ ok: true } | { ok: false; error: string }>;
  children?: React.ReactNode;
}) {
  const [pending, startTransition] = useTransition();
  const [answered, setAnswered] = useState(false);
  const [gone, setGone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useRedrawNudge(pending, answered);
  if (gone) return <li className="text-[15px] text-muted">{done}</li>;
  return (
    <li>
      <p className="flex flex-wrap items-baseline gap-x-3 text-[18px] leading-[1.5] text-text">
        <RahatTag />
        <span>{text}</span>
      </p>
      <p className="mt-1 flex flex-wrap items-center gap-x-4 text-[15px] text-muted">
        {href ? (
          <a href={href} className="underline underline-offset-2 hover:text-text">
            {under}
          </a>
        ) : (
          <span>{under}</span>
        )}
        <TextButton
          busy={pending}
          onClick={() => {
            if (pending) return;
            setError(null);
            setAnswered(false);
            startTransition(async () => {
              const result = await act();
              setAnswered(true);
              if (!result.ok) setError(result.error);
              else setGone(true);
            });
          }}
        >
          {button}
        </TextButton>
      </p>
      <FormMessage error={error} />
      {children}
    </li>
  );
}

export default function RahatLines({ slug, first, lines, patterns, told = [], marksWrong }: Props) {
  return (
    <div className="grid gap-12 xl:grid-cols-2">
      <section aria-labelledby="rahat-colleagues">
        <h2 id="rahat-colleagues" className="font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight">
          {COPY.colleaguesHeading}
        </h2>
        <p className="mt-2 text-[15px] text-muted">{COPY.colleaguesHint(first)}</p>
        {lines.length === 0 ? (
          <p className="mt-4 text-[15px] text-muted">{COPY.noneYet}</p>
        ) : (
          <ul className="mt-4 grid gap-5">
            {lines.map((l) => (
              <Line key={l.id} text={l.text} under={l.from} button={COPY.wrong} done={COPY.wrongDone} act={() => markRahatLineWrong(slug, l.id)} />
            ))}
          </ul>
        )}
      </section>
      <section aria-labelledby="rahat-numbers">
        <h2 id="rahat-numbers" className="font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight">
          {COPY.numbersHeading}
        </h2>
        <p className="mt-2 text-[15px] text-muted">{COPY.numbersHint(first)}</p>
        {patterns.length === 0 ? (
          <p className="mt-4 text-[15px] text-muted">{COPY.noneYet}</p>
        ) : (
          <ul className="mt-4 grid gap-5">
            {patterns.map((p) => (
              <Line key={p.id} text={p.text} under={p.proof} href={p.href} button={COPY.notUseful} done={COPY.hiddenDone} act={() => hidePatternForMe(slug, p.id)}>
                {p.told ? <Told slug={slug} told={p.told} marksWrong={marksWrong} /> : null}
              </Line>
            ))}
          </ul>
        )}
        {told.length > 0 ? (
          <section aria-labelledby="rahat-told" className="mt-8">
            <h3 id="rahat-told" className="font-heading font-semibold text-text text-[20px] leading-[1.25]">
              {COPY.toldHeading}
            </h3>
            <p className="mt-1 text-[15px] text-muted">{COPY.toldHint}</p>
            <ul className="mt-3 grid gap-5">
              {told.map((t) => (
                <li key={t.told.tellingId}>
                  <p className="text-[18px] leading-[1.5] text-text">{t.words}</p>
                  <Told slug={slug} told={t.told} marksWrong={marksWrong} />
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </section>
    </div>
  );
}
