"use client";

/**
 * The originals, when admitting a child offered a seat on an entry-level
 * list (docs/admissions.md, step 21a): each claim that earned points, ticked
 * once the office has seen the original paper and it matches the upload
 * (the owner, 6 October 2026). Admitting waits until every one is ticked
 * (the form disables its button; the database refuses too). A paper that
 * doesn't match withdraws the offer, asked once more: the claim counts no
 * points and the child stays on the waiting list for the next list (the
 * owner, 8 October 2026). Then the application's page opens by a full page
 * load, as accepting does (#252).
 */

import { useState, useTransition } from "react";
import { PrimaryButton, TextButton } from "@/app/[school]/admin/ui/buttons";
import { FormMessage, TextAreaField, WIDTH } from "@/app/[school]/admin/ui/fields";
import { endOffer } from "@/app/actions/entry-offers";
import type { Terms } from "@/lib/terms";
import { acceptCopy } from "./copy";

export type OriginalClaim = { kind: string; label: string; points: number; proof: "upload" | "birth_certificate"; seen: boolean };

export default function Originals({
  school,
  applicationId,
  claims,
  ticked,
  onTick,
  terms,
}: {
  school: string;
  applicationId: string;
  claims: OriginalClaim[];
  ticked: string[];
  onTick: (kind: string, on: boolean) => void;
  terms: Terms;
}) {
  const words = acceptCopy(terms).originals;
  const [asking, setAsking] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const withdraw = (kind: string) =>
    startTransition(async () => {
      setError(null);
      const result = await endOffer(school, applicationId, "original_mismatch", kind, note);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      window.location.assign(`/${school}/admissions/${applicationId}`);
    });

  return (
    <section className="flex flex-col gap-4 rounded-md border border-border bg-surface p-5 sm:p-6" aria-labelledby="originals-heading">
      <h2 id="originals-heading" className="font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight">
        {words.heading}
      </h2>
      <p className="max-w-[70ch] text-[15px] leading-[1.55] text-muted">{words.intro}</p>
      {claims.length === 0 ? (
        <p className="text-[15px] text-text">{words.none}</p>
      ) : (
        <ul className="flex flex-col divide-y divide-border">
          {claims.map((c) => (
            <li key={c.kind} className="flex flex-col gap-3 py-3">
              <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
                <label className="flex min-h-[44px] cursor-pointer items-center gap-3 text-[18px] text-text">
                  <input
                    type="checkbox"
                    className="h-5 w-5 accent-[var(--color-primary)]"
                    checked={ticked.includes(c.kind)}
                    disabled={pending}
                    onChange={(e) => onTick(c.kind, e.target.checked)}
                  />
                  <span>
                    <span className="font-medium">{c.label}</span>
                    <span className="text-muted"> · {words.points(c.points)}</span>
                    <span className="block text-[15px] text-muted">{c.proof === "upload" ? words.proofUploaded : words.proofBirth}</span>
                    <span className="block text-[15px] text-muted">{c.proof === "upload" ? words.seen : words.seenBirth}</span>
                  </span>
                </label>
                {asking !== c.kind ? (
                  <TextButton
                    type="button"
                    disabled={pending}
                    onClick={() => {
                      setAsking(c.kind);
                      setNote("");
                      setError(null);
                    }}
                  >
                    {words.mismatch}
                  </TextButton>
                ) : null}
              </div>
              {asking === c.kind ? (
                <div className="flex flex-col items-start gap-3 rounded-lg border border-edge bg-bg p-4">
                  <p className="max-w-[70ch] text-[18px] text-text">{words.mismatchAsk(c.label)}</p>
                  <TextAreaField
                    id={`mismatch-${c.kind}`}
                    label={words.noteLabel}
                    hint={words.noteHint}
                    value={note}
                    onChange={(e) => setNote(e.target.value.slice(0, 300))}
                    rows={2}
                    width={WIDTH.wide}
                  />
                  <div className="flex flex-wrap items-center gap-3">
                    <PrimaryButton type="button" busy={pending} onClick={() => withdraw(c.kind)}>
                      {words.mismatchYes}
                    </PrimaryButton>
                    <TextButton type="button" onClick={() => setAsking(null)}>
                      {words.cancel}
                    </TextButton>
                  </div>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      <FormMessage error={error} done={claims.length > 0 && claims.every((c) => ticked.includes(c.kind)) ? words.allSeen : null} />
    </section>
  );
}
