"use client";

/**
 * "Early collection" on a child's record and on the family's page
 * (docs/early-collection.md): the school's rule for the child, the list of
 * people other than the parents who may collect him (at a school that keeps
 * one), and his recent early collections.
 *
 * What the person may do comes from the database (child_collect_rule()):
 * the office records a collection after checking an ID ("Collect early"),
 * by one of the parents child_collect_parents() gives it or a person on the
 * list, says one recorded today was a wrong entry, and, where the office keeps the
 * list, adds and takes off names; where the family keeps it, the family does.
 * The handlers passed in call the server actions, which hold no rule of
 * their own, and answer with the child's early collection as it now stands.
 */

import { useState } from "react";
import { PrimaryButton, SecondaryButton, TextButton } from "@/app/[school]/admin/ui/buttons";
import { useDeleteConfirm } from "@/components/app/ConfirmDelete";
import { NO_ANSWER } from "@/components/app/save-form";
import { ChoiceGroup, FormMessage, TextField, WIDTH } from "@/app/[school]/admin/ui/fields";
import { COLLECT_WORDS, ID_CHECKS, isIdCheck, type CollectParent, type IdCheck } from "@/lib/early-collection/collect";
import type { ChildCollect } from "@/lib/early-collection/read";
import { dayWithWeekday } from "@/lib/school/dates";

const H2 = "font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight";
const H3 = "font-heading font-semibold text-text text-[20px] leading-[1.25]";
const NOTE = "text-[15px] leading-[1.55] text-muted";
const words = COLLECT_WORDS;

/**
 * What a handler answers: the child's early collection now (null: saved, but read again by reloading), or why not,
 * with the record as it now stands when a colleague changed it since the page read it (#1631).
 */
export type CollectAnswer = { ok: true; collect: ChildCollect | null } | { ok: false; error: string; present?: ChildCollect };

export default function CollectPanel({
  child,
  today,
  collect: read,
  onRecord,
  onWrong,
  onAdd,
  onRemove,
  reader = "school",
  listNote,
  className = "mt-10",
}: {
  child: string;
  /** Today in India, YYYY-MM-DD: a wrong entry can be marked only on the day. */
  today: string;
  collect: ChildCollect;
  onRecord?: (input: { parentId: string | null; personId: string | null; idChecked: IdCheck }) => Promise<CollectAnswer>;
  onWrong?: (collectionId: string) => Promise<CollectAnswer>;
  onAdd?: (input: { name: string; relation: string; phone: string }) => Promise<CollectAnswer>;
  onRemove?: (personId: string) => Promise<CollectAnswer>;
  /** Whose page this is: the family reads "You have listed nobody yet" about its own list. */
  reader?: "school" | "family";
  /** Shown under the list's heading: the family's "Who is this?". */
  listNote?: React.ReactNode;
  /** The section's spacing on its page. */
  className?: string;
}) {
  const [collect, setCollect] = useState(read);
  // A new reading from the page (another part of the record saved, and the page read itself again) replaces the one
  // kept here, so the parents and the list "Collected by" offers are never older than the page.
  const [given, setGiven] = useState(read);
  if (read !== given) {
    setGiven(read);
    setCollect(read);
  }
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { askDelete, deleteDialog } = useDeleteConfirm(!busy);

  async function run(act: () => Promise<CollectAnswer>, after?: () => void) {
    if (busy) return;
    setBusy(true);
    setError(null);
    setDone(null);
    // No answer at all: the change may have been saved, so the words say to look before trying again (as School set-up does).
    const answer = await act().catch((): CollectAnswer => ({ ok: false, error: NO_ANSWER }));
    setBusy(false);
    if (!answer.ok) {
      // Refused because the record changed since the page read it: show it as it now stands, beside the reason,
      // so a person already off the list or a collection already marked is no longer offered (#1631).
      if (answer.present) setCollect(answer.present);
      setError(answer.error);
      return;
    }
    if (answer.collect) setCollect(answer.collect);
    else window.location.reload();
    setDone(words.saved);
    after?.();
  }

  const keepsList = collect.rule === "family_list" || collect.rule === "office_list" ? collect.keepsList : null;
  const listed = collect.people.filter((p) => p.removedAt === null);
  const takenOff = collect.people.filter((p) => p.removedAt !== null);

  return (
    <section id="early-collection" aria-labelledby="early-collection-heading" className={`${className} scroll-mt-6`}>
      <h2 id="early-collection-heading" className={H2}>
        {words.heading}
      </h2>
      <p className={`mt-2 max-w-[70ch] ${NOTE}`}>{words.rule(collect.rule, child)}</p>

      {collect.rule !== null && collect.mayRecord && onRecord ? (
        <RecordForm child={child} parents={collect.parents} listed={keepsList ? listed : []} busy={busy} onSubmit={(input, close) => run(() => onRecord(input), close)} />
      ) : null}

      {keepsList ? (
        <div className="mt-6">
          <h3 className={H3}>{words.listHeading}</h3>
          {listed.length === 0 ? (
            <p className={`mt-2 ${NOTE}`}>{reader === "family" && keepsList === "family" ? words.listEmptyYours(child) : words.listEmpty(keepsList)}</p>
          ) : null}
          {listNote}
          <ul className="mt-2 divide-y divide-border">
            {listed.map((p) => (
              <li key={p.id} className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 py-3">
                <span>
                  <span className="text-[17px] text-text">
                    {p.name} ({p.relation}), {p.phone}
                  </span>
                  <span className={`block ${NOTE}`}>{words.addedBy(p.addedBy, p.addedByRelation)}</span>
                </span>
                {collect.mayAdd && onRemove ? (
                  // Nothing is deleted on one press (the owner, 22 December 2026): the box asks first, then closes
                  // and the panel takes them off, showing a refusal in its own line as for every other step. While
                  // another step is saving, Remove cannot be pressed and an open box is dropped, so a confirmed
                  // removal is never lost behind it.
                  <TextButton
                    type="button"
                    busy={busy}
                    aria-haspopup="dialog"
                    aria-label={words.removeWho(p.name)}
                    onClick={() =>
                      askDelete({ what: words.removeWhat(p.name, child), note: words.removeNote, verb: "remove", onConfirm: () => void run(() => onRemove(p.id)) })
                    }
                  >
                    {words.remove}
                  </TextButton>
                ) : null}
              </li>
            ))}
            {takenOff.map((p) => (
              <li key={p.id} className={`py-3 ${NOTE}`}>
                {p.name} ({p.relation}). {words.removedBy(p.removedBy)}
              </li>
            ))}
          </ul>
          {collect.mayAdd && onAdd ? <AddForm busy={busy} onSubmit={(input, clear) => run(() => onAdd(input), clear)} /> : null}
        </div>
      ) : null}

      {collect.collections.length > 0 ? (
        <ul className="mt-6 divide-y divide-border">
          {collect.collections.map((c) => (
            <li key={c.id} className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 py-3">
              <span>
                <span className="text-[17px] text-text">{dayWithWeekday(c.collectedOn) ?? c.collectedOn}</span>
                <span className={`block ${c.inErrorAt ? "text-muted line-through" : "text-text"} text-[15px]`}>{words.collected(c)}</span>
                {c.inErrorAt ? <span className={`block ${NOTE}`}>{words.inError(c.inErrorBy)}</span> : null}
              </span>
              {onWrong && collect.mayMarkWrong && !c.inErrorAt && c.collectedOn === today ? (
                <span>
                  <TextButton type="button" busy={busy} aria-describedby={`wrong-${c.id}`} onClick={() => run(() => onWrong(c.id))}>
                    {words.wrongEntry}
                  </TextButton>
                  <span id={`wrong-${c.id}`} className="sr-only">
                    {words.wrongEntryHint}
                  </span>
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      ) : collect.rule !== null ? (
        <p className={`mt-6 ${NOTE}`}>{words.noneToday}</p>
      ) : null}

      <div className="mt-3">
        <FormMessage error={error} done={done} />
      </div>
      {deleteDialog}
    </section>
  );
}

/** "Collect early": who is collecting, and which ID was checked. */
function RecordForm({
  child,
  parents,
  listed,
  busy,
  onSubmit,
}: {
  child: string;
  parents: readonly CollectParent[];
  listed: readonly { id: string; name: string; relation: string }[];
  busy: boolean;
  onSubmit: (input: { parentId: string | null; personId: string | null; idChecked: IdCheck }, close: () => void) => void;
}) {
  const [open, setOpen] = useState(false);
  const [who, setWho] = useState("");
  const [id, setId] = useState("");
  if (!open) {
    return (
      <div className="mt-4">
        <SecondaryButton type="button" onClick={() => setOpen(true)}>
          {words.collect}
        </SecondaryButton>
      </div>
    );
  }
  const options = [
    ...parents.map((p) => ({ value: `parent:${p.id}`, label: p.relation ? `${p.name} (${p.relation.toLowerCase()})` : p.name })),
    ...listed.map((p) => ({ value: `person:${p.id}`, label: `${p.name} (${p.relation})` })),
  ];
  // A person taken off the list since the choice was made is no longer offered, and no longer chosen (#1631).
  const chosen = options.some((o) => o.value === who) ? who : "";
  return (
    <form
      noValidate
      className="mt-4 max-w-[48rem] rounded-md border border-border bg-surface p-5"
      onSubmit={(e) => {
        e.preventDefault();
        const [kind, ref] = chosen.split(":");
        onSubmit(
          { parentId: kind === "parent" ? ref : null, personId: kind === "person" ? ref : null, idChecked: isIdCheck(id) ? id : ("" as IdCheck) },
          () => {
            setOpen(false);
            setWho("");
            setId("");
          },
        );
      }}
    >
      <ChoiceGroup name={`collect-who-${child}`} legend={words.whoLabel} options={options} value={chosen} onChange={setWho} readOnly={busy} layout="column" />
      <div className="mt-4">
        <ChoiceGroup
          name={`collect-id-${child}`}
          legend={words.idLabel}
          options={ID_CHECKS.map((v) => ({ value: v, label: words.idOptions[v].label, description: words.idOptions[v].description }))}
          value={id}
          onChange={setId}
          readOnly={busy}
          layout="row"
        />
      </div>
      <div className="mt-5 flex flex-wrap gap-3">
        <PrimaryButton type="submit" busy={busy}>
          {busy ? words.recording : words.record}
        </PrimaryButton>
        <TextButton
          type="button"
          onClick={() => {
            // Cancel forgets who came and which ID was checked, as a save does: the next collection starts empty.
            setOpen(false);
            setWho("");
            setId("");
          }}
        >
          {words.cancel}
        </TextButton>
      </div>
    </form>
  );
}

/** Adds a person to the list: name, relation and mobile. */
function AddForm({ busy, onSubmit }: { busy: boolean; onSubmit: (input: { name: string; relation: string; phone: string }, clear: () => void) => void }) {
  const [name, setName] = useState("");
  const [relation, setRelation] = useState("");
  const [phone, setPhone] = useState("");
  return (
    <form
      noValidate
      className="mt-4 flex flex-wrap items-end gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit({ name, relation, phone }, () => {
          setName("");
          setRelation("");
          setPhone("");
        });
      }}
    >
      <TextField id="collect-name" label={words.nameLabel} value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoComplete="off" width={WIDTH.name} />
      <TextField id="collect-relation" label={words.relationLabel} hint={words.relationHint} value={relation} onChange={(e) => setRelation(e.target.value)} maxLength={40} autoComplete="off" width={WIDTH.short} />
      <TextField id="collect-phone" label={words.phoneLabel} value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" autoComplete="off" width={WIDTH.short} />
      <PrimaryButton type="submit" busy={busy}>
        {busy ? words.adding : words.add}
      </PrimaryButton>
    </form>
  );
}
