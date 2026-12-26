"use client";

/**
 * School set-up › Clubs, houses and teams › Give houses: the Sections with
 * how many of their children have no house, and the children of one Section
 * with a house to choose for each. "Share evenly" fills in only the children
 * who have none; the admin changes any of it, and nothing is kept until Save,
 * which saves the whole Section or none of it.
 *
 * One Section at a time: another one opens by a plain page load, and so does
 * the Section itself once it is saved, because Next.js 15.5 can leave a long
 * page on screen after an in-app move or a save (#252). While something here
 * is not saved, a press on another Section asks for Save or Undo first.
 *
 * The rules are the database's (migration 20261223080000): only the admin
 * gives a house, and joining one ends the child's place in the other.
 */

import { useState } from "react";
import { saveHouses } from "@/app/actions/setup-clubs";
import { houseCounts, houseOf, runningChoices, shareEvenly, unsavedHouses, type HouseChoices } from "@/lib/school/house-places";
import type { Terms } from "@/lib/terms";
import { ADMIN_COPY } from "../../copy";
import { PrimaryButton, SecondaryButton, TextButton } from "../../ui/buttons";
import { FormMessage } from "../../ui/fields";
import { useSetupAction } from "../../ui/useSetupAction";
import ColourSpot from "../ColourSpot";
import { clubsCopy, type ClubsCopy } from "../copy";
import type { HouseView, HousesPage, SectionChild, SectionHousesView } from "./read";

const LINK =
  "inline-flex min-h-[44px] items-center text-[15px] text-text underline underline-offset-4 decoration-1 decoration-muted/40 hover:decoration-muted";

export default function HousesManager({
  school,
  terms,
  houses,
  inSchool,
  sections,
  shown,
  saved,
}: {
  school: string;
  terms: Terms;
  houses: readonly HouseView[];
  inSchool: HousesPage["inSchool"];
  sections: readonly SectionHousesView[];
  shown: NonNullable<HousesPage["shown"]>;
  /** How many children the save that brought the admin here changed; null when none did. */
  saved: number | null;
}) {
  const copy = clubsCopy(terms).houses;
  const ids = houses.map((h) => h.id);
  const [chosen, setChosen] = useState<HouseChoices>({});
  const [saveFirst, setSaveFirst] = useState(false);
  // Saved, and the page is loading afresh.
  const [leaving, setLeaving] = useState(false);
  const action = useSetupAction();
  const busy = action.pending || leaving;

  const choices = runningChoices(chosen, ids);
  const unsaved = unsavedHouses(shown.children, choices);
  const counts = houseCounts(shown.children, choices, ids);
  const choose = (more: HouseChoices) => {
    action.setError(null);
    setSaveFirst(false);
    setChosen({ ...choices, ...more });
  };
  const href = (id: string) => `/${school}/admin/clubs/houses?section=${encodeURIComponent(id)}`;
  const at = sections.findIndex((s) => s.id === shown.id);
  const next = [...sections.slice(at + 1), ...sections.slice(0, at)].find((s) => s.without > 0);

  return (
    <div className="mt-8 grid items-start gap-8 @min-[56rem]:grid-cols-[17rem_minmax(0,1fr)]">
      <nav aria-label={copy.sections}>
        <ul className="grid max-h-[14rem] gap-1.5 overflow-y-auto @min-[36rem]:grid-cols-3 @min-[56rem]:max-h-none @min-[56rem]:grid-cols-1">
          {sections.map((s) => (
            <li key={s.id}>
              <SectionLink
                copy={copy}
                section={s}
                href={href(s.id)}
                shown={s.id === shown.id}
                onPress={(event) => {
                  if (unsaved.length === 0 && !busy) return;
                  event.preventDefault();
                  setSaveFirst(!busy);
                }}
              />
            </li>
          ))}
        </ul>
      </nav>

      <section aria-labelledby="section-shown" className="min-w-0">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-b border-border pb-3">
          <h2 id="section-shown" className="font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight">
            {shown.label}
          </h2>
          {shown.children.length > 0 ? (
            <SecondaryButton type="button" busy={busy || counts.none === 0} onClick={() => choose(shareEvenly(shown.children, choices, ids, inSchool))}>
              {copy.share}
            </SecondaryButton>
          ) : null}
          <FormMessage error={null} done={saved !== null && unsaved.length === 0 ? copy.saved(shown.label, saved) : null} />
          {next && unsaved.length === 0 && counts.none === 0 ? (
            // A plain link: Next.js 15.5 stalls its Link on long pages (#252).
            <a href={href(next.id)} className={LINK}>
              {copy.next}
            </a>
          ) : null}
        </div>
        {shown.children.length === 0 ? (
          <p className="mt-4 text-[15px] text-muted">{copy.noChildren(shown.label)}</p>
        ) : (
          <>
            <ul aria-label={copy.children(shown.label)} className="gap-x-12 @min-[104rem]:columns-2">
              {shown.children.map((c) => (
                <li key={c.id} className="break-inside-avoid border-b border-border py-2">
                  <ChildRow copy={copy} child={c} houses={houses} house={houseOf(c, choices)} busy={busy} onChoose={(house) => choose({ [c.id]: house })} />
                </li>
              ))}
            </ul>
            {/* Kept at the foot of the screen while the list scrolls; the top is the reminders' and meetings' bar (app/[school]/layout.tsx). */}
            <div className="sticky bottom-0 z-10 -mx-1 flex flex-wrap items-center justify-between gap-x-8 gap-y-2 border-t border-border bg-bg px-1 py-3">
              <dl aria-label={copy.counts(shown.label)} className="flex flex-wrap gap-x-6 gap-y-1 text-[15px]">
                {houses.map((h) => (
                  <div key={h.id} className="flex items-baseline gap-x-2">
                    <dt className="text-muted">
                      {h.colour ? <ColourSpot colour={h.colour} /> : null}
                      {h.name}
                    </dt>
                    <dd className="font-medium tabular-nums text-text">{counts.houses[h.id]}</dd>
                  </div>
                ))}
                <div className="flex items-baseline gap-x-2">
                  <dt className="text-muted">{copy.noneCount}</dt>
                  <dd className="font-medium tabular-nums text-text">{counts.none}</dd>
                </div>
              </dl>
              <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
                <FormMessage error={action.error ?? (saveFirst && unsaved.length > 0 ? copy.saveFirst(shown.label) : null)} done={null} />
                {unsaved.length > 0 && !busy ? (
                  <>
                    <p className="text-[15px] text-muted">{copy.unsaved(unsaved.length)}</p>
                    <TextButton
                      type="button"
                      onClick={() => {
                        action.setError(null);
                        setSaveFirst(false);
                        setChosen({});
                      }}
                    >
                      {copy.undo}
                    </TextButton>
                  </>
                ) : null}
                <PrimaryButton
                  type="button"
                  busy={busy || unsaved.length === 0}
                  onClick={() => {
                    setSaveFirst(false);
                    action.run(() => saveHouses(school, unsaved), {
                      onDone: ({ changed }) => {
                        setLeaving(true);
                        window.location.assign(`${href(shown.id)}&saved=${changed}`);
                      },
                    });
                  }}
                >
                  {busy ? ADMIN_COPY.common.saving : ADMIN_COPY.common.save}
                </PrimaryButton>
              </div>
            </div>
          </>
        )}
      </section>
    </div>
  );
}

function SectionLink({
  copy,
  section: s,
  href,
  shown,
  onPress,
}: {
  copy: ClubsCopy["houses"];
  section: SectionHousesView;
  href: string;
  shown: boolean;
  onPress: (event: React.MouseEvent) => void;
}) {
  const state = s.children === 0 ? copy.empty : s.without === 0 ? copy.allGiven : copy.left(s.without);
  return (
    // A plain link: Next.js 15.5 stalls its Link on long pages (#252).
    <a
      href={href}
      onClick={onPress}
      aria-current={shown ? "true" : undefined}
      className={`flex min-h-[44px] items-center justify-between gap-3 rounded-md border px-3 py-2 text-[15px] focus-visible:outline-2 focus-visible:outline-primary focus-visible:-outline-offset-2 ${
        shown ? "border-text bg-text text-bg" : "border-border text-text hover:bg-surface"
      }`}
    >
      <span className="font-medium">{s.label}</span>
      <span className={`text-right ${shown ? "text-bg/85" : s.without > 0 ? "text-text" : "text-muted"}`}>{state}</span>
    </a>
  );
}

function ChildRow({
  copy,
  child: c,
  houses,
  house,
  busy,
  onChoose,
}: {
  copy: ClubsCopy["houses"];
  child: SectionChild;
  houses: readonly HouseView[];
  /** The house shown as chosen; null for none. */
  house: string | null;
  /** While a save runs: what is chosen stays as it was sent. */
  busy: boolean;
  onChoose: (house: string | null) => void;
}) {
  const options: { id: string | null; name: string; colour: HouseView["colour"] }[] = [...houses, { id: null, name: copy.none, colour: null }];
  return (
    <fieldset className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
      <legend className="sr-only">{c.name}</legend>
      <p aria-hidden="true" className="flex min-w-[12rem] flex-1 items-baseline gap-x-3 text-[15px] text-text">
        <span className="w-7 shrink-0 text-right tabular-nums text-muted">{c.rollNo ?? ""}</span>
        <span className="min-w-0">{c.name}</span>
      </p>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => {
          const checked = o.id === house;
          return (
            <label
              key={o.id ?? "none"}
              className={`relative flex min-h-[44px] cursor-pointer items-center rounded-md border px-3 text-[15px] transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-primary ${
                checked ? "border-text bg-surface text-text ring-1 ring-text" : "border-border bg-bg text-muted hover:border-muted"
              }`}
            >
              <input
                type="radio"
                name={`house-${c.id}`}
                checked={checked}
                disabled={busy}
                onChange={() => onChoose(o.id)}
                // Fills the whole chip, unseen: the chip's own edge shows what is chosen.
                className="absolute inset-0 m-0 h-full w-full cursor-pointer opacity-0"
              />
              <span>
                {o.colour ? <ColourSpot colour={o.colour} quiet /> : null}
                {o.name}
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
