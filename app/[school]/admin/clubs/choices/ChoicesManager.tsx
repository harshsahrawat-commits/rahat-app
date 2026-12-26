"use client";

/**
 * School set-up › Clubs, houses and teams › Club choices: every running club
 * as families read it before they choose, one row each, with its places and
 * its Classes under its name, so that the row fits a laptop. "Edit" opens the
 * row's own form under it, one at a time, and one Save keeps all of it or
 * none.
 *
 * Who may write it, and what a club may say, is the database's
 * (save_club_details(), migration 20261223230000).
 */

import { useId, useRef, useState } from "react";
import { saveClubDetails } from "@/app/actions/setup-club-choices";
import { classesInShort, isReadyForFamilies } from "@/lib/school/club-choices";
import type { SetupField } from "@/lib/school/setup-result";
import type { Terms } from "@/lib/terms";
import { ADMIN_COPY } from "../../copy";
import { PrimaryButton, TextButton } from "../../ui/buttons";
import CheckChip from "../../ui/CheckChip";
import { FormMessage, TextAreaField, TextField, WIDTH } from "../../ui/fields";
import { useSetupAction } from "../../ui/useSetupAction";
import { clubsCopy, type ClubsCopy } from "../copy";
import type { ClassOption, ClubView } from "./read";

const H2 = "font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight focus:outline-none";
const TH = "py-2 pr-6 text-left text-[15px] font-medium text-muted";
const TD = "py-3 pr-6 align-top text-[15px] leading-[1.5]";

type ChoicesCopy = ClubsCopy["choices"];
type Saving = ReturnType<typeof useSetupAction>;

export default function ChoicesManager({ school, terms, clubs, classes }: { school: string; terms: Terms; clubs: readonly ClubView[]; classes: readonly ClassOption[] }) {
  const copy = clubsCopy(terms).choices;
  const [opened, setOpen] = useState<string | null>(null);
  // Closed by someone else meanwhile, the club and its form are gone, and the others can be edited.
  const open = clubs.some((c) => c.id === opened) ? opened : null;
  const [announce, setAnnounce] = useState<string | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  // Held here, not in the form, which is gone once saved while the page may still be waiting to redraw (#252).
  const save = useSetupAction();
  const close = (message: string | null) => {
    setOpen(null);
    setAnnounce(message);
    heading.current?.focus();
  };

  return (
    <section aria-labelledby="clubs" className="mt-10">
      <div className="flex flex-wrap items-baseline gap-x-6 gap-y-1">
        <h2 ref={heading} id="clubs" tabIndex={-1} className={H2}>
          {copy.heading}
        </h2>
        <p className="text-[15px] text-muted">{copy.ready(clubs.filter(isReadyForFamilies).length, clubs.length)}</p>
        <FormMessage done={announce} />
      </div>
      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[44rem] table-fixed border-collapse [overflow-wrap:anywhere]">
          <colgroup>
            <col className="w-[28%]" />
            <col />
            <col />
            <col className="w-[4rem]" />
          </colgroup>
          <thead>
            <tr className="border-b border-edge">
              <th scope="col" className={TH}>{copy.columns.club}</th>
              <th scope="col" className={TH}>{copy.columns.about}</th>
              <th scope="col" className={TH}>{copy.columns.learns}</th>
              <td />
            </tr>
          </thead>
          {clubs.map((c) => (
            <tbody key={c.id} className="border-b border-border">
              <tr>
                <th scope="row" className={`${TD} text-left font-medium text-text`}>
                  {c.name}
                  {c.note ? <span className="block font-normal text-muted">{c.note}</span> : null}
                  <span className="block font-normal text-muted">
                    {copy.places(c.places)} · {c.everyClass ? copy.everyClass : classesInShort(classes, new Set(c.classes)) || copy.noClass}
                  </span>
                </th>
                <td className={TD}>{c.about ?? <span className="text-muted">{copy.notWritten}</span>}</td>
                <td className={TD}>{c.learns ?? <span className="text-muted">{copy.notWritten}</span>}</td>
                <td className="align-top text-right">
                  {open === null ? (
                    <TextButton
                      type="button"
                      busy={save.pending}
                      aria-label={copy.editAria(c.name)}
                      onClick={() => {
                        save.setError(null);
                        setAnnounce(null);
                        setOpen(c.id);
                      }}
                    >
                      {copy.edit}
                    </TextButton>
                  ) : null}
                </td>
              </tr>
              {open === c.id ? (
                <tr>
                  <td colSpan={4} className="pb-5">
                    <ClubForm action={save} school={school} terms={terms} copy={copy} club={c} classes={classes} onClose={close} />
                  </td>
                </tr>
              ) : null}
            </tbody>
          ))}
        </table>
      </div>
    </section>
  );
}

// ─── what families read about one club ───────────────────────────────────────

function ClubForm({
  action,
  school,
  terms,
  copy,
  club: c,
  classes,
  onClose,
}: {
  action: Saving;
  school: string;
  terms: Terms;
  copy: ChoicesCopy;
  club: ClubView;
  classes: readonly ClassOption[];
  onClose: (message: string | null) => void;
}) {
  const [about, setAbout] = useState(c.about ?? "");
  const [learns, setLearns] = useState(c.learns ?? "");
  const [places, setPlaces] = useState(c.places === null ? "" : String(c.places));
  const [everyClass, setEveryClass] = useState(c.everyClass);
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set(c.classes));
  const [field, setField] = useState<SetupField | null>(null);
  const idBase = useId();
  const cancel = () => {
    if (!action.pending) onClose(null);
  };
  const errorFor = (at: SetupField) => (field === at ? action.error : null);
  // No limit on the box itself, which would cut the end off a pasted line without a word: Save says it is too long.
  const line = { rows: 3, readOnly: action.pending, width: "w-full" };

  return (
    <form
      noValidate
      aria-label={copy.editAria(c.name)}
      onSubmit={(e) => {
        e.preventDefault();
        if (action.pending) return;
        setField(null);
        action.run(
          async () => {
            const result = await saveClubDetails(school, c.id, { about, learns, places, everyClass, classes: [...chosen] });
            if (!result.ok) setField(result.field ?? null);
            return result;
          },
          { onDone: () => onClose(copy.saved(c.name)) },
        );
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") cancel();
      }}
      className="flex flex-col gap-4 rounded-md border border-border bg-surface px-5 py-4"
    >
      <div className="grid items-start gap-x-8 gap-y-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_14rem]">
        <TextAreaField {...line} id={`${idBase}-about`} label={copy.columns.about} hint={copy.aboutHint} placeholder={copy.aboutExample} value={about} onChange={(e) => setAbout(e.target.value)} autoFocus error={errorFor("about")} />
        <TextAreaField {...line} id={`${idBase}-learns`} label={copy.columns.learns} hint={copy.learnsHint} placeholder={copy.learnsExample} value={learns} onChange={(e) => setLearns(e.target.value)} error={errorFor("learns")} />
        <TextField
          id={`${idBase}-places`}
          label={copy.columns.places}
          hint={copy.placesHint}
          inputMode="numeric"
          value={places}
          onChange={(e) => setPlaces(e.target.value)}
          readOnly={action.pending}
          autoComplete="off"
          error={errorFor("places")}
          width={WIDTH.number}
        />
      </div>
      <fieldset aria-describedby={errorFor("classes") ? `${idBase}-classes-error` : undefined}>
        <legend className="text-[15px] font-medium text-text">{copy.columns.classes}</legend>
        <div className="mt-1.5 flex flex-wrap gap-2">
          <CheckChip checked={everyClass} readOnly={action.pending} onChange={() => setEveryClass(!everyClass)}>
            {copy.everyClass}
          </CheckChip>
          {everyClass
            ? null
            : classes.map((k) => (
                <CheckChip
                  key={k.id}
                  checked={chosen.has(k.id)}
                  readOnly={action.pending}
                  onChange={() => {
                    const next = new Set(chosen);
                    if (!next.delete(k.id)) next.add(k.id);
                    setChosen(next);
                  }}
                >
                  {k.name}
                </CheckChip>
              ))}
        </div>
        {errorFor("classes") ? (
          <p id={`${idBase}-classes-error`} className="mt-1.5 text-[15px] text-primary-hover">
            {clubsCopy(terms).errors.noClass}
          </p>
        ) : null}
      </fieldset>
      <div className="flex flex-wrap items-center gap-3">
        <PrimaryButton type="submit" busy={action.pending}>
          {action.pending ? ADMIN_COPY.common.saving : ADMIN_COPY.common.save}
        </PrimaryButton>
        <TextButton type="button" onClick={cancel}>
          {ADMIN_COPY.common.cancel}
        </TextButton>
      </div>
      <FormMessage error={field === null ? action.error : null} />
    </form>
  );
}
