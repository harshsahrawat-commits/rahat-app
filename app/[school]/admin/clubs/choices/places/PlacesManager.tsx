"use client";

/**
 * Who gets which club, before it is saved: the clubs with how many children
 * each would have, then the children in none, and the one list that is open
 * with what each child's family chose and the club proposed. The admin may
 * choose another club for any child; "Give places" asks first, then saves the
 * whole list or none of it. "Undo" takes back every change at once, so it asks
 * first too.
 *
 * A child whose club is changed stays in the open list until another one is
 * opened, so a wrong press can be put right where it was made. The changes wait
 * in this browser (kept.ts) until they are saved, so leaving the page loses none.
 *
 * The proposal is lib/school/club-turns.ts's; that a round gets its places
 * once, and only after its last day, is the database's (place_club_children(),
 * migration 20261223230000).
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { placeClubChildren } from "@/app/actions/setup-club-choices";
import { countPlaces, groupPlaces, NO_CLUB, NO_PLACE, NOT_ANSWERED, placeOptions, placesToSave, whichChoice, type Places } from "@/lib/school/club-places";
import type { RoundChild } from "@/lib/school/club-round";
import type { Terms } from "@/lib/terms";
import { andList } from "../../../subjects/copy";
import { PrimaryButton, TextButton } from "../../../ui/buttons";
import { FormMessage } from "../../../ui/fields";
import { useSetupAction } from "../../../ui/useSetupAction";
import { clubsCopy, type ClubsCopy } from "../../copy";
import { keepChanges, keptChanges } from "./kept";
import Question from "./Question";
import type { PlacesClub } from "./read";

type PlacesCopy = ClubsCopy["choices"]["giving"];

const KEEP = "keep";
const NONE = "none";

/** The list the page opens with: the children without a place, while there are any. */
function openFirst(lists: ReadonlyMap<string, RoundChild[]>, clubs: readonly string[]) {
  const key = lists.get(NO_PLACE)!.length > 0 ? NO_PLACE : (clubs[0] ?? NOT_ANSWERED);
  return { key, shown: lists.get(key) ?? [] };
}

export default function PlacesManager({
  school,
  terms,
  round,
  lastDay,
  schoolDecides,
  clubs,
  pupils,
  proposed,
}: {
  school: string;
  terms: Terms;
  round: string;
  /** The list below was made from the answers families gave until the end of it. */
  lastDay: string;
  /** The school gives every place itself: nobody has a turn, and no club is proposed. */
  schoolDecides: boolean;
  clubs: readonly PlacesClub[];
  pupils: readonly RoundChild[];
  proposed: Places;
}) {
  const { choices } = clubsCopy(terms);
  const copy = choices.giving;
  const ranks = [choices.round.columns.first, choices.round.columns.second, choices.round.columns.third];
  const running = useMemo(() => clubs.filter((c) => !c.closed), [clubs]);
  const ids = useMemo(() => running.map((c) => c.id), [running]);
  const nameOf = useMemo(() => new Map(clubs.map((c) => [c.id, c.name] as const)), [clubs]);

  // Only what the admin changed; the rest is the proposal.
  const [mine, setMine] = useState<Places>({});
  const places = useMemo(() => ({ ...proposed, ...mine }), [proposed, mine]);
  const lists = useMemo(() => groupPlaces(pupils, places, ids), [pupils, places, ids]);
  const counts = useMemo(() => countPlaces(pupils, places, running), [pupils, places, running]);
  const [open, setOpen] = useState(() => openFirst(lists, ids));
  // Whose question is open, and the button that takes the keyboard back once it is closed.
  const [asking, setAsking] = useState<"give" | "undo" | null>(null);
  const [focusOn, setFocusOn] = useState<"give" | "undo" | null>(null);
  // Saved, and the page is loading Club choices afresh.
  const [leaving, setLeaving] = useState(false);
  const action = useSetupAction();
  const busy = action.pending || leaving;
  const changed = Object.keys(mine).length;
  const turns = useMemo(() => pupils.filter((c) => c.turn !== null).length, [pupils]);

  // What was changed here before the page was left, once: from then on every change is kept.
  const back = useRef(false);
  useEffect(() => {
    if (back.current) return;
    back.current = true;
    const kept = keptChanges({ round, lastDay, pupils, clubs: ids, proposed });
    if (Object.keys(kept).length === 0) return;
    setMine(kept);
    setOpen(openFirst(groupPlaces(pupils, { ...proposed, ...kept }, ids), ids));
  }, [round, lastDay, pupils, ids, proposed]);
  const change = (next: Places) => {
    setMine(next);
    keepChanges({ round, lastDay }, next);
  };

  const close = (to: "give" | "undo" | null) => {
    action.setError(null);
    setAsking(null);
    setFocusOn(to);
  };

  const full = (id: string) => {
    const limit = running.find((c) => c.id === id)?.places ?? null;
    return limit !== null && (counts.get(id) ?? 0) >= limit;
  };
  const place = (child: string, value: string) => {
    // The keyboard stays in this child's box.
    close(null);
    const next = { ...mine };
    const club = value === NONE ? null : value;
    if (value === KEEP || (child in proposed && proposed[child] === club)) delete next[child];
    else next[child] = club;
    change(next);
  };

  const hints: Record<string, string> = { [NO_PLACE]: schoolDecides ? copy.noPlaceYet : copy.noPlaceHint, [NOT_ANSWERED]: copy.notAnsweredHint, [NO_CLUB]: copy.noClubHint };
  const lines = [
    ...running.map((c) => {
      const n = counts.get(c.id) ?? 0;
      return { key: c.id, name: c.name, state: c.places === null ? copy.children(n) : copy.of(n, c.places), over: c.places !== null && n > c.places };
    }),
    ...([[NO_PLACE, copy.noPlace], [NOT_ANSWERED, copy.notAnswered], [NO_CLUB, copy.noClub]] as const)
      .map(([key, name]) => ({ key, name, count: lists.get(key)!.length }))
      // Shown while it has a child, and while it is open.
      .filter((l) => l.count > 0 || l.key === open.key)
      .map((l) => ({ key: l.key as string, name: l.name as string, state: copy.children(l.count), over: false })),
  ];

  return (
    <div className="mt-8 grid items-start gap-8 [overflow-wrap:anywhere] @min-[64rem]:grid-cols-[19rem_minmax(0,1fr)]">
      <ul aria-label={copy.lists} className="grid gap-1.5 @min-[36rem]:grid-cols-2 @min-[64rem]:grid-cols-1">
        {lines.map((l) => {
          const shown = l.key === open.key;
          return (
            <li key={l.key}>
              <button
                type="button"
                aria-pressed={shown}
                onClick={() => setOpen({ key: l.key, shown: lists.get(l.key) ?? [] })}
                className={`flex min-h-[44px] w-full cursor-pointer items-center justify-between gap-3 rounded-md border px-3 py-2 text-left text-[15px] focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2 ${
                  shown ? "border-text bg-text text-bg" : "border-border text-text hover:bg-surface"
                }`}
              >
                <span className="font-medium">{l.name}</span>
                <span className={`shrink-0 text-right tabular-nums ${shown ? "text-bg/85" : l.over ? "font-medium text-primary-hover" : "text-muted"}`}>{l.state}</span>
              </button>
            </li>
          );
        })}
      </ul>

      <section aria-labelledby="open-list" className="min-w-0">
        <div className="border-b border-edge pb-3">
          <h2 id="open-list" className="font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight">
            {lines.find((l) => l.key === open.key)?.name}
          </h2>
          {hints[open.key] ? <p className="mt-1 text-[15px] leading-[1.5] text-muted">{hints[open.key]}</p> : null}
        </div>
        {open.shown.length === 0 ? (
          <p className="mt-4 text-[15px] text-muted">{copy.empty}</p>
        ) : (
          <table className="w-full table-fixed border-collapse">
            <colgroup>
              <col className="w-[30%]" />
              <col />
              <col className="w-[15rem]" />
            </colgroup>
            <thead className="sr-only">
              <tr>
                <th scope="col">{copy.columns.child}</th>
                <th scope="col">{copy.columns.chose}</th>
                <th scope="col">{copy.columns.place}</th>
              </tr>
            </thead>
            <tbody>
              {open.shown.map((c) => (
                <ChildRow key={c.id} copy={copy} ranks={ranks} turns={turns} child={c} place={places[c.id]} options={placeOptions(c, places[c.id], ids)} nameOf={nameOf} running={ids} full={full} busy={busy} onPlace={(value) => place(c.id, value)} />
              ))}
            </tbody>
          </table>
        )}

        {/* Kept at the foot of the screen while the list scrolls, as on Give houses. */}
        <div className="sticky bottom-0 z-10 -mx-1 flex flex-wrap items-center justify-end gap-x-5 gap-y-2 border-t border-border bg-bg px-1 py-3">
          {asking === "undo" ? (
            <Question
              words={copy.undoQuestion(changed)}
              yes={copy.undo}
              busy={false}
              onCancel={() => close("undo")}
              onYes={() => {
                change({});
                close("give");
              }}
            />
          ) : asking === "give" ? (
            <Question
              words={copy.question(Object.values(places).filter((p) => p !== null).length, lists.get(NO_PLACE)!.length)}
              yes={busy ? copy.giving : copy.confirm}
              busy={busy}
              onCancel={() => close("give")}
              onYes={() =>
                action.run(() => placeClubChildren(school, round, lastDay, placesToSave(places)), {
                  onDone: () => {
                    keepChanges({ round, lastDay }, {});
                    setLeaving(true);
                    window.location.assign(`/${school}/admin/clubs/choices`);
                  },
                })
              }
            />
          ) : (
            <>
              {changed > 0 ? (
                <>
                  <p className="text-[15px] text-muted">{copy.changed(changed)}</p>
                  <TextButton type="button" autoFocus={focusOn === "undo"} onClick={() => setAsking("undo")}>
                    {copy.undo}
                  </TextButton>
                </>
              ) : null}
              <PrimaryButton type="button" autoFocus={focusOn === "give"} onClick={() => setAsking("give")}>
                {copy.give}
              </PrimaryButton>
            </>
          )}
          <FormMessage error={action.error} />
        </div>
      </section>
    </div>
  );
}

function ChildRow({
  copy,
  ranks,
  turns,
  child: c,
  place,
  options,
  nameOf,
  running,
  full,
  busy,
  onPlace,
}: {
  copy: PlacesCopy;
  /** "First choice", "Second choice", "Third choice". */
  ranks: readonly string[];
  /** How many children have a turn. */
  turns: number;
  child: RoundChild;
  /** Undefined while the child keeps what he has. */
  place: string | null | undefined;
  options: readonly string[];
  nameOf: ReadonlyMap<string, string>;
  running: readonly string[];
  full: (club: string) => boolean;
  busy: boolean;
  onPlace: (value: string) => void;
}) {
  const rank = place ? whichChoice(c, place) : null;
  return (
    <tr className="border-b border-border">
      <th scope="row" className="py-2.5 pr-4 text-left align-top text-[15px] font-medium leading-[1.5] text-text">
        {c.name}
        {c.section ? <span className="block font-normal text-muted">{c.section}</span> : null}
        {c.turn !== null ? <span className="block font-normal text-muted tabular-nums">{copy.turn(c.turn, turns)}</span> : null}
      </th>
      <td className="py-2.5 pr-4 align-top text-[15px] leading-[1.5]">
        {c.clubs === null ? (
          <span className="text-muted">{copy.noAnswer}</span>
        ) : c.clubs.length === 0 ? (
          <span className="text-muted">{copy.noClub}</span>
        ) : (
          c.clubs.map((id, i) => (
            <span key={id} className={id === place ? "font-medium text-text" : "text-muted"}>
              {i > 0 ? ", " : null}
              {running.includes(id) ? nameOf.get(id) : copy.closed(nameOf.get(id) ?? "")}
            </span>
          ))
        )}
        {c.nowIn.length > 0 ? <span className="block text-muted">{copy.nowIn(andList(c.nowIn.flatMap((id) => nameOf.get(id) ?? [])))}</span> : null}
      </td>
      <td className="py-2 align-top">
        <select
          aria-label={copy.placeOf(c.name)}
          disabled={busy}
          value={place === undefined ? KEEP : (place ?? NONE)}
          onChange={(e) => onPlace(e.target.value)}
          className="min-h-[44px] w-full rounded-md border border-edge bg-bg px-3 pr-8 text-[15px] text-text hover:border-muted focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2"
        >
          {c.clubs === null ? <option value={KEEP}>{copy.keep}</option> : null}
          {options.map((id) => (
            <option key={id} value={id}>
              {id !== place && full(id) ? copy.full(nameOf.get(id) ?? "") : nameOf.get(id)}
            </option>
          ))}
          <option value={NONE}>{c.clubs !== null && c.clubs.length > 0 ? copy.noPlace : copy.noClub}</option>
        </select>
        {rank !== null ? <p className="mt-1 text-[15px] text-muted">{ranks[rank - 1]}</p> : null}
      </td>
    </tr>
  );
}
