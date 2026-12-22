import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { saveFeePayWays } from "@/app/actions/fees-ways";
import { isThePrincipal } from "@/app/[school]/cover/month-read";
import { timeInIndia } from "@/lib/agent/cards";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import { feesOnAt, keepsFeesAt } from "@/lib/fees/reads";
import { WAYS_CHANGE_WORDS, waysChangeLines, waysPageView, type WaysChange } from "@/lib/fees/ways-changes";
import { isAdminAt, readWaysChanges } from "@/lib/fees/ways-changes-read";
import { FEES_WAYS_WORDS as words } from "@/lib/fees/words";
import { staffForPage } from "@/lib/school/staff-actor";
import { arrivedOn } from "@/lib/waiting/information";
import PayWaysForm, { type PayWaysValues } from "./PayWaysForm";

// Online payments (docs/fees.md, part 7): whether families may pay the
// school directly from Rahat, by UPI (the UPI ID and name read from the
// school's own QR picture) or by bank transfer (the account). Only the admin
// sets or changes them (Harsh, 22 December 2026), through
// fees_set_pay_ways(), which keeps each change, old and new. Whoever keeps
// fees sees them, read-only, as the families' QR carries them; the principal
// sees them too, with the admin, and the changes below them, of which each is
// told (lib/fees/ways-changes.ts). With neither way on, families see no
// "Pay" (check 8). Everyone else finds the page not there.
export const metadata: Metadata = { title: `${words.title} — Rahat` };

export default async function FeeWaysPage({ params }: { params: Promise<{ school: string }> }) {
  const { school } = await params;
  const actor = await staffForPage(school);
  if (!actor) notFound();
  const [keeps, admin, principal, feesOn] = await Promise.all([keepsFeesAt(actor), isAdminAt(actor), isThePrincipal(actor), feesOnAt(actor)]);
  // With fees off, nobody here reads the ways to pay, the principal included (fees_pay_ways()).
  const view = waysPageView({ keeps, admin, principal, feesOn });
  if (!view) notFound();
  const { data, error: readError } = await actor.supabase.rpc("fees_pay_ways", { s: actor.schoolId });
  if (readError) throw new Error(`Couldn't read the ways to pay: ${readError.message}`);
  const row = data?.[0];
  const values: PayWaysValues = {
    upiOn: row?.upi_on ?? false,
    upiId: row?.upi_id ?? "",
    upiName: row?.upi_name ?? "",
    merchantCode: row?.upi_merchant_code ?? "",
    bankOn: row?.bank_on ?? false,
    holder: row?.bank_holder ?? "",
    account: row?.bank_account ?? "",
    ifsc: row?.bank_ifsc ?? "",
    bankName: row?.bank_name ?? "",
  };
  // The database shows the changes to the admin and the principal only, every one of them (review of #1555).
  const changes = admin || principal ? await readWaysChanges(actor) : null;

  return (
    <div className={`${PAGE_GUTTER} py-8 sm:py-12`}>
      <p>
        {/* The principal who does not keep fees has no Fees page to go back to: hers is the school's home. */}
        <a href={keeps ? `/${school}/fees` : `/${school}`} className="text-[15px] text-muted underline underline-offset-4 decoration-muted/40 hover:text-text">
          ← {keeps ? words.back : words.home}
        </a>
      </p>
      <h1 className="mt-3 font-heading font-semibold text-text text-[32px] leading-[1.15]">{words.title}</h1>
      <p className={`mt-3 text-muted text-[18px] leading-[1.55] ${PROSE}`}>{view === "form" ? words.intro : words.introSeeOnly}</p>
      {view === "form" ? <PayWaysForm action={saveFeePayWays.bind(null, school)} values={values} /> : <PayWaysSeen values={values} />}
      {changes ? <WaysChanges changes={changes} /> : null}
    </div>
  );
}

/** The ways to pay as they stand, for whoever keeps fees and the principal, who change nothing here. */
function PayWaysSeen({ values }: { values: PayWaysValues }) {
  const shown = (v: string) => v || WAYS_CHANGE_WORDS.none;
  return (
    <div className="mt-8 flex flex-col gap-5">
      <section className="rounded-xl border border-border bg-surface px-6 py-5">
        <h2 className="text-[18px] font-semibold text-text">
          {words.upi} · {values.upiOn ? WAYS_CHANGE_WORDS.on : WAYS_CHANGE_WORDS.off}
        </h2>
        <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-6 gap-y-1.5 text-[16px]">
          <dt className="text-muted">{words.upiId}</dt>
          <dd className="font-medium text-text">{shown(values.upiId)}</dd>
          <dt className="text-muted">{words.upiName}</dt>
          <dd className="text-text">{shown(values.upiName)}</dd>
          <dt className="text-muted">{words.merchantCode}</dt>
          <dd className="text-text">{shown(values.merchantCode)}</dd>
        </dl>
      </section>
      <section className="rounded-xl border border-border bg-surface px-6 py-5">
        <h2 className="text-[18px] font-semibold text-text">
          {words.bank} · {values.bankOn ? WAYS_CHANGE_WORDS.on : WAYS_CHANGE_WORDS.off}
        </h2>
        <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-6 gap-y-1.5 text-[16px]">
          <dt className="text-muted">{words.holder}</dt>
          <dd className="text-text">{shown(values.holder)}</dd>
          <dt className="text-muted">{words.account}</dt>
          <dd className="font-medium tabular-nums text-text">{shown(values.account)}</dd>
          <dt className="text-muted">{words.ifsc}</dt>
          <dd className="text-text">{shown(values.ifsc)}</dd>
          <dt className="text-muted">{words.bankName}</dt>
          <dd className="text-text">{shown(values.bankName)}</dd>
        </dl>
      </section>
    </div>
  );
}

/** Every kept change, the newest first, field by field, for the admin and the principal. */
function WaysChanges({ changes }: { changes: readonly WaysChange[] }) {
  return (
    <section id="changes" className="mt-12">
      <h2 className="font-heading font-semibold text-text text-[24px]">{WAYS_CHANGE_WORDS.heading}</h2>
      <p className={`mt-2 text-muted text-[16px] leading-[1.55] ${PROSE}`}>{WAYS_CHANGE_WORDS.hint}</p>
      {changes.length === 0 ? (
        <p className="mt-5 text-[16px] text-text">{WAYS_CHANGE_WORDS.empty}</p>
      ) : (
        <ul className="mt-5 flex flex-col gap-4">
          {changes.map((c) => (
            <li key={c.id} className="rounded-xl border border-border bg-surface px-6 py-4">
              <p className="text-[15px] text-muted">
                {WAYS_CHANGE_WORDS.by(c.byName, `${arrivedOn(c.changedAt)}, ${timeInIndia(new Date(c.changedAt))}`)}
              </p>
              <ul className="mt-2 flex flex-col gap-1 text-[16px] text-text">
                {waysChangeLines(c).map((l) => (
                  <li key={l.field}>{WAYS_CHANGE_WORDS.line(l)}</li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
