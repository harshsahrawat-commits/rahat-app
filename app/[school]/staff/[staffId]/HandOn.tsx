"use client";

/**
 * "Hand on this account" on an admin account's page on People (audit F-039;
 * Harsh, 16 December 2026): the principal, or another admin, types the next
 * person's name and address and presses Hand on. The first press only asks,
 * in a sentence that says what happens (the person before is signed out, their
 * diary and chats are erased, both addresses get an email); the second hands
 * it on (app/actions/admin-hand-on.ts). Nothing changes on the first press.
 *
 * The page shows this part only when the database says this reader may hand
 * the account on (admin_hand_on_offered()); the action asks the database again.
 */

import { useEffect, useRef, useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { handOnAdminAccount } from "@/app/actions/admin-hand-on";
import { PrimaryButton, SecondaryButton } from "@/app/[school]/admin/ui/buttons";
import { FormMessage, TextField, WIDTH } from "@/app/[school]/admin/ui/fields";
import { checkHandOn, type HandOnField } from "@/lib/staff-page/hand-on";
import { HAND_ON_WORDS as W } from "@/lib/staff-page/hand-on-words";

export default function HandOn({ slug, staffId, holder }: { slug: string; staffId: string; holder: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [asking, setAsking] = useState<{ name: string; email: string } | null>(null);
  const [error, setError] = useState<{ text: string; field?: HandOnField } | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const backRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (asking) backRef.current?.focus();
  }, [asking]);

  function ask(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    setDone(null);
    const checked = checkHandOn({ name, email });
    if (!checked.ok) {
      setError({ text: checked.error, field: checked.field });
      return;
    }
    setError(null);
    setAsking({ name: checked.name, email: checked.email });
  }

  function handOn() {
    if (pending || !asking) return;
    const next = asking;
    startTransition(async () => {
      const result = await handOnAdminAccount(slug, staffId, next);
      setAsking(null);
      if (!result.ok) {
        setError({ text: result.error, field: result.field });
        return;
      }
      const notTold = [result.told.before ? null : holder, result.told.next ? null : result.name].filter(Boolean);
      setDone([W.done(result.name, result.email), ...notTold.map((who) => W.notTold(who as string))].join(" "));
      setName("");
      setEmail("");
      router.refresh();
    });
  }

  return (
    <section aria-labelledby="hand-on" className="mt-6 rounded-md border border-border bg-surface px-6 py-5">
      <h2 id="hand-on" className="font-heading font-semibold text-text text-[22px]">
        {W.heading}
      </h2>
      <p className="mt-1 max-w-[60rem] text-[15px] leading-[1.55] text-muted">{W.lead(holder)}</p>
      <form onSubmit={ask} className="mt-4 flex flex-col gap-4" noValidate>
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
          <TextField
            id="hand-on-name"
            label={W.name}
            value={name}
            onChange={(e) => setName(e.target.value)}
            autoComplete="off"
            disabled={asking !== null}
            error={error?.field === "name" ? error.text : null}
            width={WIDTH.name}
          />
          <TextField
            id="hand-on-email"
            label={W.email}
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="off"
            disabled={asking !== null}
            hint={W.emailHint}
            error={error?.field === "email" ? error.text : null}
            width={WIDTH.wide}
          />
        </div>
        {asking ? (
          <div role="group" aria-labelledby="hand-on-question" className="flex flex-col gap-3 rounded-md border border-edge bg-bg p-3 sm:p-4">
            <p id="hand-on-question" className="text-[15px] leading-[1.5] text-text">
              {W.question(holder, asking.name, asking.email)}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <SecondaryButton ref={backRef} type="button" busy={pending} onClick={() => setAsking(null)}>
                {W.back}
              </SecondaryButton>
              <PrimaryButton type="button" busy={pending} onClick={handOn}>
                {pending ? W.pending : W.button}
              </PrimaryButton>
            </div>
          </div>
        ) : (
          <div>
            <PrimaryButton type="submit" busy={pending}>
              {W.button}
            </PrimaryButton>
          </div>
        )}
        <FormMessage error={error && !error.field ? error.text : null} done={done} />
      </form>
    </section>
  );
}
