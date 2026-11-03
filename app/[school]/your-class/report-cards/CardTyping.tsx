"use client";

/**
 * "Typed on this card" (the documents' core, pull request 11, part b; the
 * owner's answer 1a of 3 November 2026): the places on one child's report
 * card that Rahat keeps no record of (the child's words, the parent's
 * feedback, the result of the year), as the card's layout has them. The
 * Class teacher types them and saves; a place left empty prints as a blank
 * line. While the card is with the principal, or once it is issued, they are
 * shown and not changed (the database refuses too, report_card_waiting).
 *
 * The page gives this a key per child and term, so a new child starts with
 * their own words. Saving keeps the keyboard where it is (busy, #121).
 */

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { typeOnReportCard } from "@/app/actions/report-cards";
import { PrimaryButton } from "@/app/[school]/admin/ui/buttons";
import { FormMessage, TextAreaField } from "@/app/[school]/admin/ui/fields";
import { TYPED_MAX, type TypedField } from "@/lib/documents/card-typed";
import { REPORT_CARDS_COPY as COPY } from "../copy";

export type TypedPlace = { field: TypedField; label: string; body: string };

export default function CardTyping({
  school,
  studentId,
  termId,
  places,
  locked,
}: {
  school: string;
  studentId: string;
  termId: string;
  places: TypedPlace[];
  /** Why the places can't be changed now, or null when they can. */
  locked: "waiting" | "issued" | null;
}) {
  const router = useRouter();
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries(places.map((p) => [p.field, p.body])));
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const changed = places.filter((p) => (values[p.field] ?? "").trim() !== p.body.trim());

  function save() {
    if (pending || changed.length === 0) return;
    setError(null);
    setDone(null);
    startTransition(async () => {
      const result = await typeOnReportCard(school, {
        studentId,
        termId,
        typed: Object.fromEntries(changed.map((p) => [p.field, values[p.field] ?? ""])),
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setDone(COPY.saved);
      router.refresh();
    });
  }

  return (
    <section aria-labelledby="typed" className="mb-6 rounded-md border border-border bg-bg p-5">
      <h3 id="typed" className="text-[18px] font-semibold text-text">
        {COPY.typedHeading}
      </h3>
      {locked ? (
        <>
          <p className="mt-1 text-[15px] leading-[1.5] text-muted">{locked === "waiting" ? COPY.lockedWaiting : COPY.lockedIssued}</p>
          <dl className="mt-4 flex flex-col gap-3">
            {places.map((p) => (
              <div key={p.field}>
                <dt className="text-[15px] font-medium text-text">{p.label}</dt>
                <dd className={`mt-0.5 whitespace-pre-line text-[16px] leading-[1.5] ${p.body ? "text-text" : "text-muted"}`}>
                  {p.body || COPY.typedEmpty}
                </dd>
              </div>
            ))}
          </dl>
        </>
      ) : (
        <form
          className="mt-1 flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
        >
          <p className="text-[15px] leading-[1.5] text-muted">{COPY.typedHint}</p>
          {places.map((p) => (
            <TextAreaField
              key={p.field}
              id={`typed-${p.field}`}
              label={p.label}
              value={values[p.field] ?? ""}
              rows={3}
              maxLength={TYPED_MAX}
              onChange={(e) => {
                setDone(null);
                setValues((v) => ({ ...v, [p.field]: e.target.value }));
              }}
            />
          ))}
          <div className="flex flex-wrap items-center gap-4">
            <PrimaryButton type="submit" busy={pending} disabled={!pending && changed.length === 0}>
              {pending ? COPY.saving : COPY.save}
            </PrimaryButton>
            <FormMessage error={error} done={done} />
          </div>
        </form>
      )}
    </section>
  );
}
