"use client";

import Link from "next/link";
import { useEffect, useId, useState } from "react";
import Button from "@/components/ui/Button";
import { andList } from "@/app/[school]/admin/subjects/copy";
import CheckChip from "@/app/[school]/admin/ui/CheckChip";
import { istDayOf } from "@/lib/admissions/status-view";
import { PAGE_GUTTER } from "@/lib/page-frame";
import { howManyChoices, rankClub, saidNoClub, startingPicks, whenClubsFill, type FamilyClub, type FamilyClubRound, type Picks } from "@/lib/parent/club-choices";
import { parentLabel } from "@/lib/parent/details";
import { dayWords } from "@/lib/pay/payslip";
import { firstNameOf } from "@/lib/requests/absence";
import { INFO_COPY } from "@/lib/waiting/information";
import { CLUB_ITEM_COPY } from "@/lib/waiting/club-items";
import { PARENT_COPY } from "./copy";
import { fetchChild, fetchClubChoices, saveClubChoices } from "./parent-api";
import { useParentLists } from "./ParentLists";
import { failedHeading, type Loaded } from "./parent-view";

const COPY = PARENT_COPY.clubs;
const BACK = "text-[15px] text-muted hover:text-text underline underline-offset-4 decoration-muted/40";

type Read = { name: string; schoolId: string; round: FamilyClubRound | null };

/**
 * Choosing one child's clubs, while the school asks (the owner, 22 December
 * 2026; docs/school-architecture.md, "Families choose the clubs"): every club
 * on offer with what it is and what children learn there, the new ones marked,
 * and the family's first, second and third choice beside them. "Choose Aarav's
 * clubs" in "Waiting for you" opens it.
 *
 * As on the child's own page, the identity read decides whether the page
 * exists, so another family's child gives one refusal and nothing else.
 *
 * The choice may change until the end of the last day; the endpoint decides
 * what is a choice, this page only helps give one.
 */
export default function ClubChoices({ studentId }: { studentId: string }) {
  const [read, setRead] = useState<Loaded<Read> | null>(null);

  useEffect(() => {
    let live = true;
    setRead(null);
    void (async () => {
      const child = await fetchChild(studentId);
      if (!live) return;
      if (!child.ok) return setRead(child);
      const round = await fetchClubChoices(studentId);
      if (live) setRead(round.ok ? { ok: true, value: { name: child.value.fullName, schoolId: child.value.schoolId, round: round.value } } : round);
    })();
    return () => {
      live = false;
    };
  }, [studentId]);

  return (
    <section data-page-school={read?.ok ? read.value.schoolId : undefined} className={`${PAGE_GUTTER} py-10 sm:py-14`}>
      {read === null ? (
        <p role="status" aria-live="polite" className="text-muted text-[18px]">
          {PARENT_COPY.loading}
        </p>
      ) : !read.ok ? (
        <div className="max-w-[720px]">
          <Link href="/parent" className={BACK}>
            {PARENT_COPY.family.home}
          </Link>
          <h1 className="mt-6 font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight">{failedHeading(read)}</h1>
          {/* The endpoint's own words, unrewritten. */}
          <p className="mt-4 text-muted text-[18px] leading-[1.6]">{read.error}</p>
        </div>
      ) : (
        <>
          <Link href={`/parent/children/${encodeURIComponent(studentId)}`} className={BACK}>
            {read.value.name}
          </Link>
          <h1 className="mt-6 font-heading font-semibold text-text text-[32px] leading-[1.1] tracking-tight">{COPY.heading(firstNameOf(read.value.name) || read.value.name)}</h1>
          {read.value.round ? (
            <Choosing
              key={read.value.round.id}
              studentId={studentId}
              first={firstNameOf(read.value.name) || read.value.name}
              round={read.value.round}
              onRound={(round) => setRead({ ok: true, value: { ...read.value, round } })}
            />
          ) : (
            <p className="mt-4 text-text text-[18px] leading-[1.6]">{COPY.none}</p>
          )}
        </>
      )}
    </section>
  );
}

function Choosing({
  studentId,
  first,
  round,
  onRound,
}: {
  studentId: string;
  first: string;
  round: FamilyClubRound;
  /** What the school's record says after a save, so the line under Save names who chose. */
  onRound: (round: FamilyClubRound) => void;
}) {
  const { reread } = useParentLists();
  const size = howManyChoices(round);
  const [picks, setPicks] = useState<Picks>(() => startingPicks(round));
  const [noClub, setNoClub] = useState(() => saidNoClub(round));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const yours = useId();
  const day = dayWords(round.lastDay);
  const nameOf = new Map(round.clubs.map((c) => [c.id, c.name]));

  const change = (next: { picks?: Picks; noClub: boolean }) => {
    if (saving) return;
    if (next.picks) setPicks(next.picks);
    setNoClub(next.noClub);
    setError(null);
    setSaved(false);
  };

  const save = async () => {
    const chosen = noClub ? [] : picks.filter((p) => p !== null);
    if (!noClub && chosen.length < size) return setError(COPY.unfinished[size] ?? null);
    setSaving(true);
    setError(null);
    setSaved(false);
    const done = await saveClubChoices(studentId, { round: round.id, clubs: chosen });
    if (!done.ok) {
      setSaving(false);
      return setError(done.error);
    }
    // The bell and the lists drop "Choose Aarav's clubs".
    reread();
    const next = await fetchClubChoices(studentId);
    setSaving(false);
    setSaved(true);
    // Not read back: the choices are kept all the same, so the page no longer asks for them.
    onRound(next.ok && next.value?.id === round.id ? next.value : { ...round, answer: null, askAgain: false });
  };

  const full = whenClubsFill(round);
  return (
    <>
      <p className="mt-3 max-w-[80ch] text-muted text-[18px] leading-[1.6]">
        {COPY.asks[size]?.(first, day)} {full ? COPY.whenFull[full] : null} {full === "first_come" ? (round.askAgain ? COPY.keepsTurn : COPY.losesTurn) : null}
      </p>
      {round.askAgain ? <p className="mt-2 text-text text-[18px] leading-[1.6]">{CLUB_ITEM_COPY.goneFromOffer}</p> : null}

      <div className="mt-8 grid grid-cols-1 gap-10 lg:grid-cols-[minmax(0,1fr)_320px] lg:gap-12 2xl:grid-cols-[minmax(0,1fr)_360px] 2xl:gap-16">
        <div className="@container min-w-0">
          <h2 className="sr-only">{COPY.offered}</h2>
          <ul className="grid gap-5 @2xl:grid-cols-2 @6xl:grid-cols-3">
            {round.clubs.map((c) => (
              <li key={c.id} className="min-w-0">
                <ClubCard club={c} size={size} place={noClub ? -1 : picks.indexOf(c.id)} onPlace={(place) => change({ picks: rankClub(picks, c.id, place, noClub), noClub: false })} />
              </li>
            ))}
          </ul>
        </div>

        <aside aria-labelledby={yours} className="self-start lg:sticky lg:top-24">
          <h2 id={yours} className="font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight">
            {COPY.yours}
          </h2>
          {/* Kept while "No club" is ticked, so unticking it brings the choices back. */}
          {noClub ? null : (
            <ol className="mt-4 divide-y divide-border border-y border-border">
              {picks.map((p, i) => (
                <li key={i} className="flex items-baseline gap-4 py-3 text-[18px] leading-[1.5]">
                  {size > 1 ? <span className="w-[4.5rem] shrink-0 text-muted text-[15px]">{COPY.ranks[i]}</span> : null}
                  {p !== null ? <span className="font-medium text-text [overflow-wrap:anywhere]">{nameOf.get(p)}</span> : <span className="text-muted">{COPY.notYet}</span>}
                </li>
              ))}
            </ol>
          )}
          <div className="mt-5">
            <CheckChip checked={noClub} readOnly={saving} onChange={() => change({ noClub: !noClub })}>
              {COPY.noClub}
            </CheckChip>
            <p className="mt-2 text-muted text-[15px] leading-[1.5]">{COPY.noClubHint(first)}</p>
          </div>
          <div className="mt-6">
            <Button type="button" busy={saving} onClick={() => void save()}>
              {saving ? COPY.saving : COPY.save}
            </Button>
          </div>
          <div role="status" aria-live="polite" className="mt-3 text-[15px] leading-[1.5]">
            {error ? <p className="text-primary-hover">{error}</p> : saved ? <p className="text-text">{COPY.saved(day)}</p> : null}
            {round.answer ? <p className="mt-1 text-muted">{COPY.chosenBy(parentLabel(round.answer.by, round.answer.relation), dayWords(istDayOf(round.answer.at)))}</p> : null}
          </div>
        </aside>
      </div>
    </>
  );
}

/** One club as the school describes it, with a button for each choice. */
function ClubCard({ club, size, place, onPlace }: { club: FamilyClub; size: number; place: number; onPlace: (place: number) => void }) {
  const heading = useId();
  const facts = [club.places === null ? null : COPY.places(club.places), club.inCharge.length > 0 ? PARENT_COPY.groups.inCharge(andList(club.inCharge)) : null].filter((f) => f !== null);
  return (
    <article aria-labelledby={heading} className={`flex h-full flex-col rounded-md border bg-bg px-5 py-4 [overflow-wrap:anywhere] ${place === -1 ? "border-border" : "border-text"}`}>
      <h3 id={heading} className="flex flex-wrap items-center gap-x-3 gap-y-1 font-heading font-semibold text-text text-[20px] leading-[1.3]">
        {club.name}
        {club.isNew ? (
          <span className="inline-flex items-center rounded-[6px] border border-primary px-2 text-[15px] font-semibold leading-[1.5] text-primary">{INFO_COPY.newTag}</span>
        ) : null}
      </h3>
      {club.note ? <p className="mt-0.5 text-muted text-[15px] leading-[1.5]">{club.note}</p> : null}
      <p className="mt-3 text-text text-[18px] leading-[1.5]">{club.about}</p>
      <p className="mt-3 text-muted text-[15px]">{COPY.learns}</p>
      <p className="text-text text-[18px] leading-[1.5]">{club.learns}</p>
      {facts.map((f) => (
        <p key={f} className="mt-2 text-muted text-[15px] leading-[1.5]">
          {f}
        </p>
      ))}
      <div className="mt-auto flex flex-wrap gap-2 pt-5">
        {Array.from({ length: size }, (_, i) => {
          const rank = COPY.ranks[i] ?? "";
          return (
            <button
              key={i}
              type="button"
              aria-pressed={place === i}
              aria-label={size === 1 ? COPY.joinAria(club.name) : COPY.rankAria(rank, club.name)}
              onClick={() => onPlace(i)}
              className={`inline-flex min-h-[44px] cursor-pointer items-center rounded-md border px-4 text-[15px] transition-colors focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2 ${
                place === i ? "border-text bg-text text-bg" : "border-edge bg-bg text-text hover:border-muted"
              }`}
            >
              {size === 1 ? COPY.join : rank}
            </button>
          );
        })}
      </div>
    </article>
  );
}
