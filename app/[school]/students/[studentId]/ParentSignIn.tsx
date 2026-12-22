"use client";

/**
 * The "Parent's sign-in" part of a child's record (docs/admissions.md, step
 * 9a): who signs in to Rahat for the child, and what each has answered about
 * the child. Whoever holds "admit children" (the office by default) corrects
 * the email a parent signs in with, gives the sign-in to another of the
 * child's parents (it leaves the one who had it: one parent signs in for a
 * child), or takes it away. A change or a new sign-in is asked once more in
 * place, saying what it will change, and taking one away opens the box every
 * delete opens (ConfirmDelete.tsx); both name the brothers and sisters, since a
 * parent's sign-in covers all their children at the school. The admin changes
 * it too (#1025).
 * The actions revalidate the school's pages, so the page redraws with the
 * change (useSetupAction). Arriving from "Admit child" (step 9b), it first
 * says what admitting did to the sign-in (?signIn=). On a record whose
 * admission was taken back as entered in error (`takenBack`, #894) nothing is
 * given or changed, so no welcome names a child who never joined; a sign-in
 * can still be seen and taken away.
 */

import { useState } from "react";
import { DeleteDialog } from "@/components/app/ConfirmDelete";
import { PrimaryButton, SecondaryButton } from "@/app/[school]/admin/ui/buttons";
import { FormMessage, TextField, WIDTH } from "@/app/[school]/admin/ui/fields";
import { useSetupAction } from "@/app/[school]/admin/ui/useSetupAction";
import { applicationCopy } from "@/app/[school]/admissions/[applicationId]/copy";
import { unlinkParentAccount } from "@/app/actions/guardians";
import { changeParentSignIn } from "@/app/actions/parent-sign-in";
import type { Arrival } from "@/lib/admissions/parent-sign-in-arrival";
import type { SignInState } from "@/lib/admissions/parent-sign-in-state";
import { DEFAULT_TERMS } from "@/lib/terms";
import { joinNames, relationWord, SIGN_IN_COPY as words } from "./copy";

const H2 = "font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight";

export type RecordParent = {
  guardianId: string;
  name: string;
  relation: string | null;
  email: string | null;
  isPrimary: boolean;
  signsIn: boolean;
  signInEmail: string | null;
  state: SignInState;
  /** When they confirmed or denied the child, in words. */
  atWords: string | null;
  /** Their other children at the school, whom a change to their sign-in also reaches. */
  others: { name: string; place: string | null }[];
};

type Open = { kind: "change" | "give" | "take"; guardianId: string };

const firstName = (name: string) => name.trim().split(/\s+/)[0] || name;
const childrenOf = (list: RecordParent["others"]) => joinNames(list.map((c) => (c.place ? `${c.name} (${c.place})` : c.name)));

export default function ParentSignIn({
  school,
  studentId,
  child,
  parents,
  canChange,
  isAdmin,
  arrived = null,
  takenBack = false,
}: {
  school: string;
  studentId: string;
  /** The child's first name, as the sentences say it. */
  child: string;
  parents: RecordParent[];
  canChange: boolean;
  isAdmin: boolean;
  /** What admitting just did to the sign-in, from the address. */
  arrived?: Arrival | null;
  /** The record's admission was taken back: only "Remove sign-in" is offered. */
  takenBack?: boolean;
}) {
  const done = applicationCopy(DEFAULT_TERMS).parentSignIn.done;
  const action = useSetupAction();
  const [open, setOpen] = useState<Open | null>(null);
  const [email, setEmail] = useState("");
  const [emailError, setEmailError] = useState<string | null>(null);
  const holders = parents.filter((p) => p.signsIn);

  function start(kind: Open["kind"], p: RecordParent) {
    setOpen({ kind, guardianId: p.guardianId });
    setEmail(kind === "change" ? (p.signInEmail ?? p.email ?? "") : kind === "give" ? (p.email ?? "") : "");
    setEmailError(null);
    action.setError(null);
  }

  function cancel() {
    setOpen(null);
    setEmailError(null);
    action.setError(null);
  }

  function take(p: RecordParent) {
    action.run(() => unlinkParentAccount(school, { guardianId: p.guardianId }), {
      doneMessage: words.done.taken(p.name),
      onDone: () => setOpen(null),
    });
  }

  function save(p: RecordParent) {
    if (!open) return;
    setEmailError(null);
    action.run(
      async () => {
        const result = await changeParentSignIn(school, { studentId, guardianId: p.guardianId, email });
        if (!result.ok && result.field === "email") setEmailError(result.error);
        return result;
      },
      {
        doneMessage: (r) => {
          const first = !r.emailed ? done.notEmailed : r.kind === "created" ? done.created(r.email) : done.existing(r.email);
          return r.movedFrom.length > 0 ? `${first} ${words.done.moved(joinNames(r.movedFrom))}` : first;
        },
        onDone: () => setOpen(null),
      },
    );
  }

  function stateLine(p: RecordParent): string {
    if (p.state === "confirmed") return words.confirmed(child, p.atWords ?? "");
    if (p.state === "denied") return words.denied(child, p.atWords ?? "");
    return words.pending(child);
  }

  function notes(p: RecordParent): string[] {
    if (!open) return [];
    if (open.kind === "change") return [words.notes.change(child, childrenOf(p.others))];
    if (open.kind === "take") return [words.notes.take(p.name, child, childrenOf(p.others))];
    const from = holders.filter((h) => h.guardianId !== p.guardianId);
    const fromChildren = [...new Map(from.flatMap((h) => h.others).map((c) => [`${c.name}|${c.place ?? ""}`, c])).values()];
    return [
      from.length > 0 ? words.notes.moveFrom(joinNames(from.map((h) => h.name)), child, childrenOf(fromChildren)) : null,
      p.others.length > 0 ? words.notes.alsoCovers(firstName(p.name), childrenOf(p.others)) : null,
    ].filter((n): n is string => Boolean(n));
  }

  return (
    <section aria-labelledby="parent-sign-in" className="mt-10">
      <h2 id="parent-sign-in" className={H2}>
        {words.heading}
      </h2>
      <p className="mt-2 max-w-[75ch] text-[15px] leading-[1.55] text-muted">{takenBack ? words.takenBack(child) : words.intro(child)}</p>
      {arrived === "failed" && holders.length === 0 ? (
        <p role="status" className="mt-4 text-[15px] leading-[1.55] text-text">
          {words.arrivedFailed}
        </p>
      ) : arrived && arrived !== "failed" && holders.length > 0 ? (
        <p role="status" className="mt-4 text-[15px] leading-[1.55] text-text">
          {arrived === "not-emailed"
            ? done.notEmailed
            : arrived === "created"
              ? done.created(holders[0]!.signInEmail ?? "")
              : done.existing(holders[0]!.signInEmail ?? "")}
        </p>
      ) : null}
      {parents.length === 0 ? (
        <p className="mt-4 text-[15px] text-muted">{words.noParents}</p>
      ) : (
        <>
          {/* "No parent signs in yet" would promise a sign-in to come; a taken-back record gives none. */}
          {holders.length === 0 && !takenBack ? <p className="mt-4 text-[15px] text-text">{words.nobody(child)}</p> : null}
          <ul className="mt-4 flex flex-col divide-y divide-border border-y border-border">
            {parents.map((p) => (
              <li key={p.guardianId} className="flex flex-col gap-4 py-5">
                <div className="flex flex-wrap items-start justify-between gap-x-10 gap-y-3">
                  <div className="flex min-w-0 flex-col gap-1">
                    <p className="text-[18px] text-text">
                      {p.name}{" "}
                      <span className="text-muted">
                        ({relationWord(p.relation)}
                        {p.isPrimary ? `, ${words.mainContact}` : ""})
                      </span>
                    </p>
                    <p className="text-[15px] text-text [overflow-wrap:anywhere]">{p.signsIn ? words.signsIn(p.signInEmail) : words.doesNotSignIn}</p>
                    {p.signsIn ? <p className="text-[15px] text-muted">{stateLine(p)}</p> : null}
                  </div>
                  {/* The box for taking a sign-in away is over the page, so its button stays to take the focus back. */}
                  {canChange && (!open || open.kind === "take") ? (
                    <div className="flex flex-wrap gap-3">
                      {p.signsIn ? (
                        <>
                          {takenBack ? null : (
                            <SecondaryButton
                              type="button"
                              busy={action.pending}
                              aria-label={words.actionsAria.change(firstName(p.name))}
                              onClick={() => start("change", p)}
                            >
                              {words.actions.change}
                            </SecondaryButton>
                          )}
                          {/* delete-confirm-allow: opens the box below (DeleteDialog), which asks first. */}
                          <SecondaryButton
                            type="button"
                            busy={action.pending}
                            aria-label={words.actionsAria.take(firstName(p.name))}
                            onClick={() => start("take", p)}
                          >
                            {words.actions.take}
                          </SecondaryButton>
                        </>
                      ) : takenBack ? null : (
                        <SecondaryButton
                          type="button"
                          busy={action.pending}
                          aria-label={
                            holders.length > 0 ? words.actionsAria.giveInstead(firstName(p.name)) : words.actionsAria.give(firstName(p.name))
                          }
                          onClick={() => start("give", p)}
                        >
                          {holders.length > 0 ? words.actions.giveInstead : words.actions.give}
                        </SecondaryButton>
                      )}
                    </div>
                  ) : null}
                </div>
                {open?.guardianId === p.guardianId && open.kind === "take" ? (
                  <DeleteDialog
                    what={words.takeWhat(p.name)}
                    verb="remove"
                    note={notes(p).join(" ")}
                    busy={action.pending}
                    error={action.error}
                    onConfirm={() => take(p)}
                    onCancel={cancel}
                  />
                ) : null}
                {open?.guardianId === p.guardianId && open.kind !== "take" ? (
                  <div className="flex flex-col gap-4 rounded-md border border-border bg-surface p-5">
                    <TextField
                      id={`sign-in-email-${p.guardianId}`}
                      type="email"
                      label={words.form.email}
                      hint={words.form.emailHint}
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      error={emailError}
                      autoComplete="off"
                      readOnly={action.pending}
                      width={WIDTH.wide}
                    />
                    <div className="flex max-w-[75ch] flex-col gap-1 text-[15px] leading-[1.55] text-text">
                      {notes(p).map((note) => (
                        <p key={note}>{note}</p>
                      ))}
                    </div>
                    <div className="flex flex-wrap items-center gap-3">
                      <PrimaryButton type="button" busy={action.pending} onClick={() => save(p)}>
                        {action.pending ? words.form.saving : open.kind === "change" ? words.form.saveChange : words.form.saveGive}
                      </PrimaryButton>
                      <SecondaryButton type="button" busy={action.pending} onClick={cancel}>
                        {words.actions.cancel}
                      </SecondaryButton>
                      <FormMessage error={emailError ? null : action.error} />
                    </div>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        </>
      )}
      {isAdmin && !canChange ? <p className="mt-3 text-[15px] text-muted">{words.adminNote}</p> : null}
      {open ? null : (
        <div className="mt-3">
          <FormMessage error={action.error} done={action.done} />
        </div>
      )}
    </section>
  );
}
