"use client";

/**
 * "Early collection" on a child's page for the family (docs/early-collection.md;
 * audit F-012 c, F-100 c): the school's rule for who may collect the child
 * early at reception, the list of people other than the parents who may, and
 * the child's recent collections, each with who collected, which ID the office
 * checked and who recorded it.
 *
 * At a school where the family keeps the list, a parent adds and takes off
 * names here, saying who they are with the same "Who is this?" the child's
 * details ask (DetailsSection.tsx), kept for the visit. Where the office keeps
 * it, the family reads it. While the school has not named who may collect, and
 * no collection is on record, the section does not show at all.
 *
 * It loads on its own, as every section of the page does.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { TextButton } from "@/app/[school]/admin/ui/buttons";
import { ChoiceGroup } from "@/app/[school]/admin/ui/fields";
import CollectPanel, { type CollectAnswer } from "@/components/early-collection/CollectPanel";
import { COLLECT_WORDS } from "@/lib/early-collection/collect";
import { parentLabel } from "@/lib/parent/details";
import { changeChildCollect, fetchChildCollect, type CollectChanged, type FamilyCollect } from "./parent-api";
import type { Loaded } from "./parent-view";
import { PARENT_COPY } from "./copy";
import { useWho } from "./who-choice";

const W = PARENT_COPY.childDetails;
const H2 = "font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight";

export default function EarlyCollectionSection({ studentId, childName }: { studentId: string; childName: string }) {
  const [result, setResult] = useState<Loaded<FamilyCollect> | null>(null);

  const read = useCallback(() => fetchChildCollect(studentId), [studentId]);
  // The read the page shows now, so a re-read that answers after the page moved to another child is dropped.
  const shown = useRef(read);
  useEffect(() => {
    shown.current = read;
    let live = true;
    void read().then((next) => {
      if (live) setResult(next);
    });
    return () => {
      live = false;
    };
  }, [read]);

  const loaded = result?.ok ? result.value : null;
  const [who, setWho] = useWho(loaded?.schoolId ?? "", loaded?.signedIn ?? "");

  // Nothing while loading, and nothing at a school where early collection is off with none on record.
  if (result === null) return null;
  if (!result.ok) {
    return (
      <section id="early-collection" aria-labelledby="early-collection-heading" className="scroll-mt-6">
        <h2 id="early-collection-heading" className={H2}>
          {COLLECT_WORDS.heading}
        </h2>
        {/* The endpoint's own words, unrewritten. */}
        <p className="mt-5 text-muted text-[18px] leading-[1.6]">{result.error}</p>
      </section>
    );
  }
  const { collect, speakers, today } = result.value;
  if (!collect || (collect.rule === null && collect.collections.length === 0)) return null;

  // The parent this visit speaks as: the one picked earlier in the visit, or the only one there is.
  const speaker = speakers.find((p) => p.id === who) ?? (speakers.length === 1 ? speakers[0] : null);
  const keeps = collect.mayAdd && collect.keepsList === "family";

  /** A change, as the parent this visit speaks as; a refused "who" is asked again, of the parents as they now stand. */
  async function change(ask: (by: string) => Promise<CollectChanged>): Promise<CollectAnswer> {
    if (!speaker) return { ok: false, error: COLLECT_WORDS.pickWho };
    const answer = await ask(speaker.id);
    if (!answer.ok && answer.field === "who") {
      // The parents this sign-in may speak for changed since the page read them (one was given a sign-in of their own):
      // read them again, as the child's details do, so the page stops offering that parent (#1663). A read that fails
      // keeps what is on screen, list and refusal included, as the child's details do. It is waited for, so the panel
      // stays busy until the parents shown are the current ones: an Add pressed meanwhile would be saved, then put back
      // off the screen by this older read.
      setWho(null);
      const next = await read();
      if (next.ok && shown.current === read) setResult(next);
    }
    return answer.ok ? answer : { ok: false, error: answer.error, present: answer.present };
  }

  const whoNote = !keeps ? null : speaker === null ? (
    <div className="mt-4 max-w-[48rem]">
      <ChoiceGroup
        name="collect-who"
        legend={W.who}
        hint={W.whoHint}
        layout="column"
        options={speakers.map((p) => ({ value: p.id, label: parentLabel(p.name, p.relation) }))}
        value=""
        onChange={setWho}
      />
    </div>
  ) : speakers.length > 1 ? (
    <p className="mt-3 text-[15px] text-muted">
      {W.savingAs}
      <span className="text-text">{parentLabel(speaker.name, speaker.relation)}</span>{" "}
      <TextButton type="button" onClick={() => setWho(null)} className="!min-h-0 !px-1 !py-0 underline underline-offset-4">
        {W.switchWho}
      </TextButton>
    </p>
  ) : null;

  return (
    <CollectPanel
      // Another child starts the panel afresh. A new read of this child (the parents read again after a refusal, perhaps
      // on the next day) keeps the refusal and what was typed: the panel takes the new list and day as they come.
      key={studentId}
      reader="family"
      className=""
      child={childName}
      today={today}
      collect={collect}
      listNote={whoNote}
      onAdd={keeps ? (input) => change((by) => changeChildCollect(studentId, { kind: "add", who: by, ...input })) : undefined}
      onRemove={keeps ? (personId) => change((by) => changeChildCollect(studentId, { kind: "remove", who: by, personId })) : undefined}
    />
  );
}
