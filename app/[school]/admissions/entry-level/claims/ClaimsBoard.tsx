"use client";

/**
 * The claims to check, or those decided (docs/admissions.md, step 15):
 * "Check against Rahat's records" for the office, the filters, and a card per
 * claim. Each card shows the claim and what the family said, Rahat's finding,
 * the family's address and parents to compare with, and the proof beside it;
 * the office accepts it (a typed locality with its band) or refuses it with a
 * reason, and can put a decision back to check. Each decision is saved from
 * the status this page was read at, so two people can't decide one claim at
 * once. The actions revalidate the school's pages, so the page redraws
 * (useSetupAction, which also wakes a redraw Next.js 15.5 leaves stuck, #252).
 */

import Link from "next/link";
import { useState } from "react";
import { PrimaryButton, SecondaryButton, TextButton } from "@/app/[school]/admin/ui/buttons";
import { FormMessage, SelectField, TextAreaField } from "@/app/[school]/admin/ui/fields";
import { useSetupAction } from "@/app/[school]/admin/ui/useSetupAction";
import { checkClaims, decideClaim } from "@/app/actions/entry-claims";
import { reasonsFor, type ClaimFilter, type Reason } from "@/lib/admissions/entry-claim-checks";
import type { DetailKey } from "@/lib/admissions/entry-claims";
import type { ClaimOnPage } from "@/lib/admissions/entry-scheme";
import { receivedAt } from "@/lib/admissions/applications";
import type { Terms } from "@/lib/terms";
import { claimsCopy, type ClaimsCopy } from "./copy";

export type Band = { id: string; label: string; points: number };

export default function ClaimsBoard({
  school,
  schemeId,
  decides,
  terms,
  claims,
  links,
  linksFailed,
  bands,
  filter,
  filters,
}: {
  school: string;
  schemeId: string;
  decides: boolean;
  terms: Terms;
  claims: ClaimOnPage[];
  links: Record<string, string>;
  linksFailed: boolean;
  bands: Band[];
  filter: ClaimFilter;
  filters: { key: ClaimFilter; href: string; count: number }[];
}) {
  const copy = claimsCopy(terms);
  const run = useSetupAction();

  return (
    <div className="mt-6 flex flex-col gap-8">
      {decides ? (
        <div className="flex flex-col items-start gap-2">
          <PrimaryButton
            type="button"
            busy={run.pending}
            onClick={() =>
              run.run(() => checkClaims(school, schemeId), {
                doneMessage: (r) => copy.run.done(r.accepted, r.refused, r.left),
              })
            }
          >
            {copy.run.button}
          </PrimaryButton>
          <p className="max-w-[60ch] text-[15px] leading-[1.5] text-muted">{copy.run.hint}</p>
          <FormMessage error={run.error} done={run.done} />
        </div>
      ) : (
        <p className="text-[15px] text-muted">{copy.adminNote}</p>
      )}

      <nav className="flex flex-wrap gap-2 border-b border-border pb-3" aria-label={copy.title}>
        {filters.map((f) => (
          <Link
            key={f.key}
            href={f.href}
            aria-current={f.key === filter ? "page" : undefined}
            className={`rounded-md px-3 py-1.5 text-[15px] tabular-nums ${f.key === filter ? "bg-text text-bg" : "text-text hover:bg-surface"}`}
          >
            {copy.filters[f.key]} ({f.count})
          </Link>
        ))}
      </nav>

      {claims.length === 0 ? (
        <p className="text-[18px] text-text">{copy.empty[filter]}</p>
      ) : (
        <ol className="flex flex-col gap-6">
          {claims.map((c) => (
            <li key={c.id}>
              <ClaimCard school={school} claim={c} decides={decides} links={links} bands={bands} copy={copy} />
            </li>
          ))}
        </ol>
      )}
      {linksFailed ? <p className="text-[15px] text-muted">{copy.card.couldntOpen}</p> : claims.some((c) => c.documents.length > 0) ? <p className="text-[15px] text-muted">{copy.card.linkNote}</p> : null}
    </div>
  );
}

/** What the family said for a claim, in a line. */
function answer(c: ClaimOnPage, copy: ClaimsCopy): string {
  if (c.kind === "distance") return c.locality ? [c.locality, c.option].filter(Boolean).join(", ") : copy.card.typed(c.typed ?? "");
  if (c.kind === "girl_child") return copy.card.fromGender;
  const order: DetailKey[] = ["name", "section", "parent", "year", "post"];
  const details = order
    .filter((k) => c.details[k])
    .map((k) => `${copy.card.details[k]}: ${k === "parent" ? (copy.card.relations[c.details[k]!] ?? c.details[k]) : c.details[k]}`);
  return [c.option && c.option !== "Yes" ? c.option : null, ...details].filter(Boolean).join("; ") || "—";
}

function ClaimCard({
  school,
  claim: c,
  decides,
  links,
  bands,
  copy,
}: {
  school: string;
  claim: ClaimOnPage;
  decides: boolean;
  links: Record<string, string>;
  bands: Band[];
  copy: ClaimsCopy;
}) {
  const action = useSetupAction();
  const [refusing, setRefusing] = useState(false);
  const [reason, setReason] = useState<Reason | "">("");
  const [note, setNote] = useState("");
  const [band, setBand] = useState("");
  const typed = c.kind === "distance" && c.typed !== null;
  const words = copy.card;
  const app = c.application;

  function decide(status: "accepted" | "refused" | "unchecked") {
    action.run(() => decideClaim(school, c.id, c.status, status, status === "refused" ? reason || null : null, status === "unchecked" ? "" : note, status === "accepted" && typed ? band || null : null), {
      onDone: () => {
        setRefusing(false);
        setNote("");
      },
    });
  }

  const pointsLine = c.points !== null ? words.points(c.points) : c.kind === "distance" ? null : words.groupOnly(words.groups[c.kind] ?? c.kind);

  return (
    <article className="grid gap-6 rounded-md border border-border bg-surface p-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div className="flex min-w-0 flex-col gap-4">
        <header className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
          <h2 className="font-heading font-semibold text-text text-[26px] leading-[1.25]">{app.childName}</h2>
          <span className="tabular-nums font-medium tracking-[0.02em] text-[15px] text-muted">{app.reference}</span>
          <Link href={`/${school}/admissions/${app.id}`} className="text-[15px] underline underline-offset-4 decoration-muted/60 hover:decoration-text">
            {words.openApplication}
          </Link>
        </header>

        <div className="flex flex-col gap-1">
          <p className="text-[15px] uppercase tracking-[0.06em] text-muted">{words.claimed}</p>
          <p className="text-[18px] font-medium text-text">
            {c.label}
            {pointsLine ? <span className="font-normal text-muted"> · {pointsLine}</span> : null}
          </p>
          <p className="text-[15px] text-text [overflow-wrap:anywhere]">{answer(c, copy)}</p>
          {c.finding ? (
            <p className="text-[15px] text-text">
              {c.finding === "sibling_found" || c.finding === "sibling_other_family" || c.finding === "staff_found"
                ? words.findings[c.finding](c.found ?? "")
                : words.findings[c.finding]}
            </p>
          ) : null}
        </div>

        <dl className="grid grid-cols-[minmax(7rem,auto)_minmax(0,1fr)] gap-x-5 gap-y-1.5 text-[15px]">
          <dt className="text-muted">{words.address}</dt>
          <dd className="text-text [overflow-wrap:anywhere]">{[app.address, app.locality, app.pincode].filter(Boolean).join(", ")}</dd>
          <dt className="text-muted">{words.parents}</dt>
          <dd className="text-text [overflow-wrap:anywhere]">
            {app.people.map((p) => `${p.name} (${p.relation === "guardian" && p.guardianRelation ? p.guardianRelation : (words.relations[p.relation] ?? p.relation).toLowerCase()})`).join(", ")}
          </dd>
          <dt className="text-muted">{words.group}</dt>
          <dd className="text-text">{words.groups[app.group ?? "general"] ?? app.group}</dd>
        </dl>

        {c.status !== "unchecked" ? (
          <div className="flex flex-col gap-1 text-[15px]">
            <p className="font-medium text-text">
              {c.status === "accepted"
                ? c.placed !== null && c.placedPoints !== null
                  ? words.placed(c.placed, c.placedPoints)
                  : words.accepted
                : words.refused(c.reason ? copy.reasons[c.reason] : "")}
            </p>
            {c.note ? <p className="text-text">{words.noteShown(c.note)}</p> : null}
            <p className="text-[15px] text-muted">
              {c.byRahat
                ? words.byRahat(receivedAt(c.decidedAt ?? ""))
                : c.decidedBy
                  ? words.by(c.decidedBy, receivedAt(c.decidedAt ?? ""))
                  : words.byFormer(receivedAt(c.decidedAt ?? ""))}
            </p>
          </div>
        ) : null}

        {decides ? (
          <div className="flex flex-col gap-3">
            {c.status === "unchecked" && !refusing ? (
              <div className="flex flex-wrap items-end gap-3">
                {typed ? (
                  <SelectField id={`band-${c.id}`} label={words.band} value={band} onChange={(e) => setBand(e.target.value)} width="w-full sm:max-w-[16rem]">
                    <option value="">{words.bandChoose}</option>
                    {bands.map((b) => (
                      <option key={b.id} value={b.id}>
                        {words.bandOption(b.label, b.points)}
                      </option>
                    ))}
                  </SelectField>
                ) : null}
                <PrimaryButton type="button" busy={action.pending} disabled={typed && !band} onClick={() => decide("accepted")}>
                  {typed ? words.acceptPlaced : words.accept}
                </PrimaryButton>
                <SecondaryButton
                  type="button"
                  busy={action.pending}
                  onClick={() => {
                    setRefusing(true);
                    setReason(typed ? "outside_bands" : c.finding === "no_proof" ? "no_proof" : "");
                  }}
                >
                  {words.refuse}
                </SecondaryButton>
              </div>
            ) : null}
            {c.status === "unchecked" && refusing ? (
              <div className="flex flex-col gap-3 rounded-md border border-border p-4">
                <SelectField id={`reason-${c.id}`} label={words.reason} value={reason} onChange={(e) => setReason(e.target.value as Reason | "")} width="w-full sm:max-w-[24rem]">
                  <option value="">{words.reasonChoose}</option>
                  {reasonsFor({ kind: c.kind, typedLocality: c.typed }).map((r) => (
                    <option key={r} value={r}>
                      {copy.reasons[r]}
                    </option>
                  ))}
                </SelectField>
                <TextAreaField id={`note-${c.id}`} label={words.note} hint={words.noteHint} rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
                <div className="flex flex-wrap gap-3">
                  <PrimaryButton type="button" busy={action.pending} disabled={!reason} onClick={() => decide("refused")}>
                    {words.confirmRefuse}
                  </PrimaryButton>
                  <SecondaryButton type="button" onClick={() => setRefusing(false)}>
                    {words.cancel}
                  </SecondaryButton>
                </div>
              </div>
            ) : null}
            {c.status !== "unchecked" ? (
              <div>
                <TextButton type="button" onClick={() => decide("unchecked")}>
                  {words.undo}
                </TextButton>
              </div>
            ) : null}
            <FormMessage error={action.error} />
          </div>
        ) : null}
      </div>

      <div className="flex min-w-0 flex-col gap-3">
        <p className="text-[15px] uppercase tracking-[0.06em] text-muted">{words.proof}</p>
        {c.documents.length === 0 ? (
          <p className="text-[15px] text-muted">{c.kind === "sibling" || c.kind === "staff_child" ? words.schoolRecords : words.noProof}</p>
        ) : (
          c.documents.map((d) => {
            const href = links[d.path];
            const what = words.page(d.n);
            return (
              <figure key={d.id} className="flex flex-col gap-1.5">
                {href ? (
                  d.type === "application/pdf" ? (
                    <iframe src={href} title={`${c.label}, ${what}`} className="h-[28rem] w-full rounded border border-border bg-bg" />
                  ) : (
                    // eslint-disable-next-line @next/next/no-img-element -- a ten-minute private link, not an optimisable image
                    <img src={href} alt={`${c.label}, ${what}`} className="max-h-[28rem] w-full rounded border border-border bg-bg object-contain" />
                  )
                ) : null}
                <figcaption className="flex items-center gap-3 text-[15px] text-muted">
                  <span>{what}</span>
                  {href ? (
                    <a href={href} target="_blank" rel="noreferrer" aria-label={words.openLabel(`${c.label}, ${what}`)} className="text-text underline underline-offset-4 decoration-muted/60 hover:decoration-text">
                      {words.open}
                    </a>
                  ) : null}
                </figcaption>
              </figure>
            );
          })
        )}
      </div>
    </article>
  );
}
