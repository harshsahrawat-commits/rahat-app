"use client";

/**
 * The top of School set-up › Clubs, houses and teams › Club choices: asking
 * every family to choose, and picking how full clubs will give their places;
 * or, while they are asked, until when, how many have answered, how often each
 * club is chosen first, second and third, and whose families have not
 * answered. The admin may give another last day, also after the first one is
 * over but not once the draw is made, or stop asking; once it is over, "Give
 * places" opens the draw and the list of who gets which club (./places/).
 *
 * Every change is the database's to refuse (migration 20261223230000).
 */

import { useId, useRef, useState } from "react";
import { askClubChoices, moveClubRound, stopClubRound } from "@/app/actions/setup-club-choices";
import { CLUB_PLACES_BY, isReadyForFamilies, type ClubPlacesBy } from "@/lib/school/club-choices";
import { dayInWords, dayWithWeekday } from "@/lib/school/dates";
import type { SetupField } from "@/lib/school/setup-result";
import type { Terms } from "@/lib/terms";
import { ADMIN_COPY } from "../../copy";
import { andList } from "../../subjects/copy";
import { ConfirmRemove, PrimaryButton, SecondaryButton, TextButton } from "../../ui/buttons";
import CheckChip from "../../ui/CheckChip";
import { ChoiceGroup, FormMessage, TextField, WIDTH } from "../../ui/fields";
import { useSetupAction } from "../../ui/useSetupAction";
import { clubsCopy, type ClubsCopy } from "../copy";
import type { ChoicesPage, ClubView, RoundView } from "./read";

const H2 = "font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight focus:outline-none";
const TH = "py-2 pr-6 text-left text-[15px] font-medium text-muted";
const NUM = "py-2.5 pr-6 text-[18px] tabular-nums";
const day = (iso: string) => dayInWords(iso) ?? iso;

type AskCopy = ClubsCopy["choices"]["ask"];
type RoundCopy = ClubsCopy["choices"]["round"];
type Saving = ReturnType<typeof useSetupAction>;

export default function RoundPanel({
  school,
  terms,
  clubs,
  round,
  placedOn,
  way,
  today,
}: {
  school: string;
  terms: Terms;
  clubs: readonly ClubView[];
  round: RoundView | null;
  placedOn: string | null;
  way: ChoicesPage["way"];
  today: string;
}) {
  const copy = clubsCopy(terms).choices;
  const [announce, setAnnounce] = useState<string | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  // Held here, since asking and stopping each swap what this panel shows (#252).
  const save = useSetupAction();
  const done = (message: string | null) => {
    setAnnounce(message);
    heading.current?.focus();
  };

  return (
    <section aria-labelledby="families" className="mt-8 rounded-md border border-border bg-surface px-5 py-5">
      <div className="flex flex-wrap items-baseline gap-x-6 gap-y-1">
        <h2 ref={heading} id="families" tabIndex={-1} className={H2}>
          {round ? (round.over ? copy.round.over : copy.round.going) : copy.ask.heading}
        </h2>
        <FormMessage done={announce} />
      </div>
      {round ? (
        <Going school={school} copy={copy.round} round={round} today={today} action={save} onDone={done} />
      ) : (
        <Ask school={school} copy={copy.ask} clubs={clubs} placedOn={placedOn} way={way} today={today} action={save} onDone={done} />
      )}
    </section>
  );
}

// ─── asking ──────────────────────────────────────────────────────────────────

function Ask({
  school,
  copy,
  clubs,
  placedOn,
  way,
  today,
  action,
  onDone,
}: {
  school: string;
  copy: AskCopy;
  clubs: readonly ClubView[];
  placedOn: string | null;
  way: ChoicesPage["way"];
  today: string;
  action: Saving;
  onDone: (message: string) => void;
}) {
  const ready = clubs.filter(isReadyForFamilies);
  const notReady = clubs.filter((c) => !isReadyForFamilies(c)).map((c) => c.name);
  // Every ready club is on offer unless the admin takes its tick off; one written while this form is open joins them.
  const [off, setOff] = useState<ReadonlySet<string>>(new Set());
  const [lastDay, setLastDay] = useState("");
  // As the school gave places last time.
  const [placesBy, setPlacesBy] = useState(way.placesBy);
  const [takeTurns, setTakeTurns] = useState(way.takeTurns);
  const [field, setField] = useState<SetupField | null>(null);
  const idBase = useId();
  const chosen = ready.filter((c) => !off.has(c.id)).map((c) => c.id);
  const errorFor = (at: SetupField) => (field === at ? action.error : null);

  return (
    <>
      <p className="mt-2 max-w-[80ch] text-[15px] leading-[1.55] text-muted">{ready.length > 0 ? copy.intro : copy.noneReady}</p>
      {placedOn ? <p className="mt-1 text-[15px] text-muted">{copy.placed(day(placedOn))}</p> : null}
      {ready.length > 0 ? (
        <form
          noValidate
          aria-label={copy.heading}
          onSubmit={(e) => {
            e.preventDefault();
            if (action.pending) return;
            setField(null);
            action.run(
              async () => {
                const result = await askClubChoices(school, { clubs: chosen, lastDay, placesBy, takeTurns });
                if (!result.ok) setField(result.field ?? null);
                return result;
              },
              { onDone: () => onDone(copy.asked) },
            );
          }}
          className="mt-4 flex flex-col gap-4"
        >
          <fieldset aria-describedby={errorFor("clubs") ? `${idBase}-clubs-error` : undefined}>
            <legend className="text-[15px] font-medium text-text">{copy.clubs}</legend>
            <div className="mt-1.5 flex flex-wrap gap-2">
              {ready.map((c) => (
                <CheckChip
                  key={c.id}
                  checked={!off.has(c.id)}
                  readOnly={action.pending}
                  onChange={() => {
                    const next = new Set(off);
                    if (!next.delete(c.id)) next.add(c.id);
                    setOff(next);
                  }}
                >
                  {c.name}
                </CheckChip>
              ))}
            </div>
            {errorFor("clubs") ? (
              <p id={`${idBase}-clubs-error`} className="mt-1.5 text-[15px] text-primary-hover">
                {errorFor("clubs")}
              </p>
            ) : null}
            {notReady.length > 0 ? <p className="mt-1.5 text-[15px] text-muted">{copy.notReady(andList(notReady))}</p> : null}
          </fieldset>
          <TextField
            id={`${idBase}-day`}
            type="date"
            label={copy.lastDay}
            value={lastDay}
            min={today}
            onChange={(e) => setLastDay(e.target.value)}
            readOnly={action.pending}
            error={errorFor("lastDay")}
            after={dayWithWeekday(lastDay)}
            width={WIDTH.date}
          />
          <div className="max-w-[80rem]">
            <ChoiceGroup
              name={`${idBase}-places`}
              legend={copy.placesBy}
              hint={copy.placesByHint}
              options={CLUB_PLACES_BY.map((w) => ({ value: w, label: copy.ways[w].label, description: copy.ways[w].hint }))}
              value={placesBy}
              onChange={(v) => setPlacesBy(v as ClubPlacesBy)}
              readOnly={action.pending}
            >
              {placesBy === "draw" ? (
                <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1">
                  <CheckChip checked={takeTurns} readOnly={action.pending} onChange={() => setTakeTurns(!takeTurns)}>
                    {copy.turns}
                  </CheckChip>
                  <p className="text-[15px] text-muted">{copy.turnsHint}</p>
                </div>
              ) : null}
            </ChoiceGroup>
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <PrimaryButton type="submit" busy={action.pending}>
              {action.pending ? copy.asking : copy.button}
            </PrimaryButton>
            <FormMessage error={field === null || field === "placesBy" ? action.error : null} />
          </div>
        </form>
      ) : null}
    </>
  );
}

// ─── while families choose, and until the places are given ───────────────────

function Going({
  school,
  copy,
  round,
  today,
  action,
  onDone,
}: {
  school: string;
  copy: RoundCopy;
  round: RoundView;
  today: string;
  action: Saving;
  onDone: (message: string | null) => void;
}) {
  const [moving, setMoving] = useState(false);
  const last = dayWithWeekday(round.lastDay) ?? round.lastDay;
  const missing = round.asked - round.answered;

  return (
    <>
      <p className="mt-2 text-[18px] leading-[1.5] text-text">
        {round.over ? copy.was(last) : copy.until(last)} {round.asked === 0 ? copy.nobody : copy.answered(round.answered, round.asked)}{" "}
        {round.drawnOn ? copy.drawn(day(round.drawnOn)) : copy.ways[round.takeTurns ? "turns" : round.placesBy]}
        {round.notOnRahat > 0 ? <span className="text-muted"> {copy.notOnRahat(round.notOnRahat)}</span> : null}
      </p>

      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[44rem] max-w-[72rem] border-collapse">
          <thead>
            <tr className="border-b border-edge">
              <th scope="col" className={TH}>{copy.columns.club}</th>
              <th scope="col" className={TH}>{copy.columns.places}</th>
              <th scope="col" className={TH}>{copy.columns.first}</th>
              <th scope="col" className={TH}>{copy.columns.second}</th>
              <th scope="col" className={TH}>{copy.columns.third}</th>
              <th scope="col" className={TH}>{copy.columns.now}</th>
            </tr>
          </thead>
          <tbody>
            {round.clubs.map((c) => (
              <tr key={c.id} className="border-b border-border">
                <th scope="row" className="py-2.5 pr-6 text-left text-[15px] font-medium text-text">
                  {c.name}
                  {c.closed ? <span className="font-normal text-muted"> · {copy.closed}</span> : null}
                </th>
                <td className={NUM}>{c.places ?? <span className="text-[15px] text-muted">{copy.noLimit}</span>}</td>
                {c.choices.map((n, i) => (
                  <td key={i} className={NUM}>{n}</td>
                ))}
                <td className={NUM}>{c.now}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {missing > 0 ? (
        <details className="mt-4">
          <summary className="inline-flex min-h-[44px] cursor-pointer items-center rounded text-[15px] text-text underline decoration-muted/40 underline-offset-4 hover:decoration-muted focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2">
            {copy.missing} · {missing}
          </summary>
          <dl className="mt-1 grid gap-x-8 gap-y-3 md:grid-cols-[6rem_minmax(0,1fr)]">
            {round.notAnswered.map((s) => (
              <div key={s.section ?? ""} className="contents">
                <dt className="text-[15px] font-medium text-text">
                  {s.section ?? copy.noSection} · {s.children.length}
                </dt>
                <dd className="text-[15px] leading-[1.6] text-muted">{s.children.map((c) => (c.onRahat ? c.name : `${c.name} (${copy.offRahat})`)).join(", ")}</dd>
              </div>
            ))}
          </dl>
        </details>
      ) : null}

      <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2">
        {moving ? (
          <Move
            school={school}
            copy={copy}
            round={round}
            today={today}
            action={action}
            onClose={(message) => {
              setMoving(false);
              // Cancelled too: the box that held the keyboard's place is gone.
              onDone(message);
            }}
          />
        ) : (
          <>
            {round.over ? (
              <a
                href={`/${school}/admin/clubs/choices/places`}
                className="inline-flex min-h-[44px] items-center justify-center rounded-md bg-primary px-4 py-2 text-[15px] font-medium text-on-primary transition-colors hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2"
              >
                {copy.give}
              </a>
            ) : null}
            {round.drawnOn ? null : (
              <SecondaryButton
                type="button"
                busy={action.pending}
                onClick={() => {
                  action.setError(null);
                  setMoving(true);
                }}
              >
                {copy.change}
              </SecondaryButton>
            )}
            <ConfirmRemove
              label={copy.stop}
              ariaLabel={copy.stop}
              question={copy.stopQuestion(round.over)}
              confirmLabel={copy.stop}
              pendingLabel={copy.stopping}
              cancelLabel={ADMIN_COPY.common.cancel}
              pending={action.pending}
              error={action.error}
              onConfirm={() => action.run(() => stopClubRound(school, round.id), { onDone: () => onDone(copy.stopped) })}
              onCancel={() => action.setError(null)}
            />
          </>
        )}
      </div>
    </>
  );
}

function Move({
  school,
  copy,
  round,
  today,
  action,
  onClose,
}: {
  school: string;
  copy: RoundCopy;
  round: RoundView;
  today: string;
  action: Saving;
  onClose: (message: string | null) => void;
}) {
  const [on, setOn] = useState(round.over ? "" : round.lastDay);
  const id = useId();
  const cancel = () => {
    if (action.pending) return;
    // "Stop asking" beside it shares this save, and would open with a day's refusal in it.
    action.setError(null);
    onClose(null);
  };
  return (
    <form
      noValidate
      aria-label={copy.change}
      onSubmit={(e) => {
        e.preventDefault();
        if (action.pending) return;
        action.run(() => moveClubRound(school, round.id, on), { onDone: () => onClose(copy.changed(day(on))) });
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") cancel();
      }}
      className="flex flex-col gap-3"
    >
      <TextField
        id={id}
        type="date"
        label={clubsCopy().choices.ask.lastDay}
        value={on}
        min={today}
        onChange={(e) => setOn(e.target.value)}
        readOnly={action.pending}
        autoFocus
        error={action.error}
        after={dayWithWeekday(on)}
        width={WIDTH.date}
      />
      <div className="flex flex-wrap items-center gap-3">
        <PrimaryButton type="submit" busy={action.pending}>
          {action.pending ? ADMIN_COPY.common.saving : ADMIN_COPY.common.save}
        </PrimaryButton>
        <TextButton type="button" onClick={cancel}>
          {ADMIN_COPY.common.cancel}
        </TextButton>
      </div>
    </form>
  );
}
