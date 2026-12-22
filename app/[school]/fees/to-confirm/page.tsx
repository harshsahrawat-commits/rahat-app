import { SaveForm } from "@/components/app/SaveForm";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Button from "@/components/ui/Button";
import { TextAreaField, TextField, WIDTH } from "@/app/[school]/admin/ui/fields";
import { confirmFeeClaim, markFeeClaimNotReceived } from "@/app/actions/fees-claims";
import { todayInIndia } from "@/lib/attendance/register";
import { readWaitingClaims } from "@/lib/fees/claims-read";
import { feesForPage } from "@/lib/fees/reads";
import { FEES_CLAIMS_WORDS as words, feesClaimsError } from "@/lib/fees/words";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import { dayWords, formatRupees, monthWords } from "@/lib/pay/payslip";

// Payments to confirm (docs/fees.md, part 7; check 6 and 7): every family's
// "I've paid" still waiting, oldest first. Mr Arun finds each in the
// school's bank statement by its reference or note, then confirms it, which
// records the payment and prints its receipt into the child's documents, or
// marks it not received with a note for the family, when the months are
// owed again and no receipt is made. Only for whoever keeps fees, and the
// admin (feesForPage()); the rest find it not there.
export const metadata: Metadata = { title: `${words.title} — Rahat` };

export default async function FeesToConfirmPage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string }>;
  searchParams: Promise<{ confirmed?: string; shown?: string; told?: string; error?: string }>;
}) {
  const { school } = await params;
  const actor = await feesForPage(school);
  if (!actor) notFound();
  const asked = await searchParams;
  const error = feesClaimsError(asked.error);
  const done = asked.confirmed
    ? asked.shown === "no"
      ? words.confirmedNotShown(asked.confirmed)
      : words.confirmed(asked.confirmed)
    : asked.told
      ? words.toldNotReceived
      : null;
  const claims = await readWaitingClaims(actor);
  const today = todayInIndia();
  const confirm = confirmFeeClaim.bind(null, school);
  const notReceived = markFeeClaimNotReceived.bind(null, school);

  return (
    <div className={`${PAGE_GUTTER} py-8 sm:py-12`}>
      <p>
        <a href={`/${school}/fees`} className="text-[15px] text-muted underline underline-offset-4 decoration-muted/40 hover:text-text">
          ← {words.back}
        </a>
      </p>
      <h1 className="mt-3 font-heading font-semibold text-text text-[32px] leading-[1.15]">{words.title}</h1>
      <p className={`mt-3 text-muted text-[18px] leading-[1.55] ${PROSE}`}>{words.intro}</p>
      {error ? (
        <p role="alert" className="mt-4 text-[16px] text-error">
          {error}
        </p>
      ) : done ? (
        <p role="status" className="mt-4 text-[16px] text-text">
          {done}
        </p>
      ) : null}

      {claims.length === 0 ? (
        <p className="mt-8 text-[18px] text-text">{words.none}</p>
      ) : (
        <ul className="mt-8 flex flex-col gap-5">
          {claims.map((c) => (
            <li key={c.id} className="rounded-xl border border-border bg-surface px-6 py-5">
              <div className="flex flex-wrap items-baseline justify-between gap-x-8 gap-y-2">
                <p className="text-[18px] font-semibold text-text">
                  <a href={`/${school}/fees/children/${c.studentId}`} className="text-primary underline-offset-4 hover:text-primary-hover hover:underline">
                    {c.child}
                  </a>
                  {c.admissionNo ? <span className="ml-2 text-[15px] font-normal text-muted">{c.admissionNo}</span> : null}
                </p>
                <p className="text-[22px] font-semibold tabular-nums text-text">{formatRupees(c.amount)}</p>
              </div>
              <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-6 gap-y-1.5 text-[16px] sm:grid-cols-[auto_1fr_auto_1fr]">
                <dt className="text-muted">{words.paidBy}</dt>
                <dd className="text-text">
                  {c.payer} · {words.ways[c.way] ?? c.way}
                </dd>
                <dt className="text-muted">{words.months}</dt>
                <dd className="text-text">{c.months.map(monthWords).join(", ")}</dd>
                <dt className="text-muted">{words.reference}</dt>
                <dd className="font-medium tabular-nums text-text">{c.reference}</dd>
                <dt className="text-muted">{words.note}</dt>
                <dd className="font-medium text-text">{c.note}</dd>
                <dt className="text-muted">{words.paidOn}</dt>
                <dd className="text-text">{dayWords(c.paidOn)}</dd>
              </dl>
              <div className="mt-5 flex flex-wrap items-start gap-x-10 gap-y-5">
                <SaveForm action={confirm} className="flex flex-wrap items-end gap-4">
                  <input type="hidden" name="claim" value={c.id} />
                  <TextField
                    id={`received-${c.id}`}
                    name="received_on"
                    type="date"
                    label={words.receivedOn}
                    hint={words.receivedOnHint}
                    min={c.paidOn}
                    max={today}
                    width={WIDTH.date}
                  />
                  <Button type="submit">{words.confirm}</Button>
                </SaveForm>
                <details className="min-w-0 max-w-[36rem]">
                  <summary className="inline-flex min-h-[44px] cursor-pointer items-center rounded-md border border-edge bg-bg px-5 py-3 text-[15px] font-medium text-text hover:border-muted">
                    {words.notReceived}
                  </summary>
                  <SaveForm action={notReceived} className="mt-3 flex flex-col gap-3">
                    <input type="hidden" name="claim" value={c.id} />
                    <TextAreaField id={`why-${c.id}`} name="note" label={words.why} hint={words.whyHint} maxLength={300} rows={2} />
                    <div>
                      <Button type="submit" variant="secondary">
                        {words.notReceived}
                      </Button>
                    </div>
                  </SaveForm>
                </details>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
