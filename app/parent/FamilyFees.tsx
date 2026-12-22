"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import QRCode from "qrcode";
import Button from "@/components/ui/Button";
import { ChoiceGroup, TextField, WIDTH } from "@/app/[school]/admin/ui/fields";
import { upiPayLink } from "@/lib/fees/upi";
import { daysBefore, MAX_PAY_LINES, owedByNow, owedFor, payBreakdown, payLineCount, type ChildFees, type FamilyFeeMonth, type PayBreakdownRow } from "@/lib/parent/fees";
import { dayWords, formatRupees, monthWords } from "@/lib/pay/payslip";
import { PAGE_GUTTER } from "@/lib/page-frame";
import { PARENT_COPY } from "./copy";
import { fetchChildren, fetchFees, fetchPayNote, sendPaid } from "./parent-api";
import TaxCertificates from "./TaxCertificates";
import { failedHeading, menuChildren, type ChildRow, type Loaded } from "./parent-view";

/**
 * The family's Fees page (docs/fees.md, part 6): each child whose school keeps
 * fees in Rahat, month by month and head by head, as on a fee receipt (the
 * owner, 30 November 2026). Where the school takes UPI or bank transfers
 * (fees_pay_ways()), "Pay" opens the school's own UPI QR with the amount and
 * the note filled in, or its bank account, and "I've paid" tells the school
 * the bank reference. The months then wait for Accounts to confirm, and the
 * receipt appears only once it does (check 6). A school with neither way on
 * shows no "Pay" at all (check 8). Under each child, the yearly fee
 * certificate for income tax (TaxCertificates.tsx). Every fact arrives through
 * the parent endpoints, like every other parent page.
 */
export default function FamilyFees() {
  const [children, setChildren] = useState<Loaded<ChildRow[]> | null>(null);

  useEffect(() => {
    let live = true;
    void fetchChildren().then((read) => {
      if (!live) return;
      setChildren(read.ok ? { ok: true, value: menuChildren(read.value).filter((c) => c.fees) } : read);
    });
    return () => {
      live = false;
    };
  }, []);

  const copy = PARENT_COPY.fees;

  return (
    <section className={`${PAGE_GUTTER} py-10 sm:py-14`}>
      <h1 className="font-heading font-semibold text-text text-[32px] leading-[1.1] tracking-tight">{copy.heading}</h1>
      <p className="mt-3 text-muted text-[18px] leading-[1.6] max-w-[70ch]">{copy.intro}</p>

      {children === null ? (
        <p role="status" aria-live="polite" className="mt-10 text-muted text-[18px]">
          {PARENT_COPY.loading}
        </p>
      ) : !children.ok ? (
        <Failed read={children} />
      ) : children.value.length === 0 ? (
        <p className="mt-10 text-text text-[18px]">{copy.office}</p>
      ) : (
        <div className="mt-10 space-y-14">
          {children.value.map((child) => (
            <ChildFeesSection key={child.id} child={child} />
          ))}
        </div>
      )}
    </section>
  );
}

function Failed({ read }: { read: { ok: false; error: string; notYours?: true } }) {
  return (
    <div className="mt-10 max-w-[720px]">
      <h2 className="font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight">{failedHeading(read)}</h2>
      {/* The endpoint's own words, unrewritten. */}
      <p className="mt-3 text-muted text-[18px] leading-[1.6]">{read.error}</p>
    </div>
  );
}

function ChildFeesSection({ child }: { child: ChildRow }) {
  const [read, setRead] = useState<Loaded<{ today: string; fees: ChildFees | null }> | null>(null);
  const [paying, setPaying] = useState(false);
  const [told, setTold] = useState<string | null>(null);

  const load = useCallback(() => {
    let live = true;
    void fetchFees(child.id).then((result) => {
      if (live) setRead(result);
    });
    return () => {
      live = false;
    };
  }, [child.id]);

  useEffect(() => load(), [load]);

  const copy = PARENT_COPY.fees;
  const heading = (
    <h2 className="font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight">{child.fullName}</h2>
  );

  if (read === null) {
    return (
      <div>
        {heading}
        <p role="status" aria-live="polite" className="mt-3 text-muted text-[18px]">
          {PARENT_COPY.loading}
        </p>
      </div>
    );
  }
  if (!read.ok) {
    return (
      <div>
        {heading}
        <p className="mt-3 text-muted text-[18px] leading-[1.6]">{read.error}</p>
      </div>
    );
  }
  const { today, fees } = read.value;
  if (!fees) {
    return (
      <div>
        {heading}
        <p className="mt-3 text-text text-[18px]">{copy.office}</p>
        {/* What was paid in an earlier session still has its certificate. */}
        <TaxCertificates studentId={child.id} />
      </div>
    );
  }

  const owedMonths = fees.months.filter((m) => m.state === "owed");
  const canPay = (fees.ways.upi !== null || fees.ways.bank !== null) && owedMonths.length > 0;
  const dueNow = owedByNow(fees.months, today);
  const payLabel = dueNow.length > 0 ? copy.pay(formatRupees(owedFor(fees.months, dueNow))) : copy.payAhead;

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          {heading}
          <p className="mt-1 text-muted text-[16px]">{copy.session(fees.sessionName)}</p>
        </div>
        {canPay && !paying ? (
          <Button
            type="button"
            onClick={() => {
              setTold(null);
              setPaying(true);
            }}
          >
            {payLabel}
          </Button>
        ) : null}
      </div>

      {told ? (
        <p role="status" className="mt-5 max-w-[70ch] rounded-md border border-border bg-surface px-5 py-4 text-text text-[16px] leading-[1.55]">
          {told}
        </p>
      ) : null}

      {paying ? (
        <PayPanel
          child={child}
          fees={fees}
          today={today}
          onClose={() => setPaying(false)}
          onSent={(note) => {
            setPaying(false);
            setTold(copy.told(note));
            load();
          }}
        />
      ) : null}

      {fees.months.length === 0 ? (
        <p className="mt-5 text-text text-[18px]">{copy.nothing}</p>
      ) : (
        <>
          {owedMonths.length === 0 ? <p className="mt-5 text-text text-[18px]">{copy.nothing}</p> : null}
          <Months months={fees.months} />
        </>
      )}

      {fees.claims.length > 0 ? <Claims fees={fees} /> : null}
      <TaxCertificates studentId={child.id} />
    </div>
  );
}

const STATE_LOOK: Record<FamilyFeeMonth["state"], string> = {
  owed: "text-text font-medium",
  waiting: "text-muted",
  paid: "text-muted",
};

/** Each month as a row; opening it shows the month's heads, as on a fee receipt. */
function Months({ months }: { months: FamilyFeeMonth[] }) {
  const copy = PARENT_COPY.fees;
  // A month with a concession shows each head's charge and what the concession takes off, so its Due adds up.
  const withConcession = (m: FamilyFeeMonth) => m.lines.some((l) => l.concession > 0);
  return (
    <ul className="mt-6 divide-y divide-border rounded-md border border-border bg-surface">
      {months.map((m) => (
        <li key={m.month}>
          <details className="group">
            <summary className="flex cursor-pointer flex-wrap items-baseline justify-between gap-x-8 gap-y-1 px-5 py-4 hover:bg-text/[0.06] focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:-outline-offset-2">
              <span className="min-w-[12rem]">
                <span className="font-medium text-text text-[18px]">{monthWords(m.month)}</span>
                <span className="ml-3 text-muted text-[15px]">{copy.dueOn(dayWords(m.dueOn))}</span>
              </span>
              <span className="flex flex-wrap items-baseline gap-x-6 text-[16px]">
                <span className="text-text tabular-nums">{formatRupees(m.due)}</span>
                <span className={STATE_LOOK[m.state]}>
                  {m.state === "owed" ? `${copy.states.owed} ${formatRupees(m.owed)}` : copy.states[m.state]}
                </span>
              </span>
            </summary>
            <div className="overflow-x-auto px-5 pb-5">
              <table className="w-full min-w-[34rem] text-left text-[15px]">
                <thead>
                  <tr className="text-muted">
                    <th scope="col" className="py-2 pr-4 font-medium">{copy.head}</th>
                    {withConcession(m) ? (
                      <>
                        <th scope="col" className="py-2 pr-4 text-right font-medium">{copy.charge}</th>
                        <th scope="col" className="py-2 pr-4 text-right font-medium">{copy.concession}</th>
                      </>
                    ) : null}
                    <th scope="col" className="py-2 pr-4 text-right font-medium">{copy.due}</th>
                    <th scope="col" className="py-2 pr-4 text-right font-medium">{copy.paid}</th>
                    <th scope="col" className="py-2 pr-4 text-right font-medium">{copy.waiting}</th>
                    <th scope="col" className="py-2 text-right font-medium">{copy.owed}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {m.lines.map((l) => (
                    <tr key={l.headId}>
                      <th scope="row" className="py-2 pr-4 font-normal text-text">{l.head}</th>
                      {withConcession(m) ? (
                        <>
                          <td className="py-2 pr-4 text-right tabular-nums text-text">{formatRupees(l.charge)}</td>
                          <td className="py-2 pr-4 text-right tabular-nums text-text">{l.concession > 0 ? `− ${formatRupees(l.concession)}` : formatRupees(0)}</td>
                        </>
                      ) : null}
                      <td className="py-2 pr-4 text-right tabular-nums text-text">{formatRupees(l.due)}</td>
                      <td className="py-2 pr-4 text-right tabular-nums text-text">{formatRupees(l.paid)}</td>
                      <td className="py-2 pr-4 text-right tabular-nums text-text">{formatRupees(l.waiting)}</td>
                      <td className="py-2 text-right tabular-nums text-text">{formatRupees(l.owed)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </li>
      ))}
    </ul>
  );
}

/**
 * What the ticked months come to, head by head, before the family pays: each
 * head's charge, the concession, what already stands paid or waits, and what
 * this payment pays, with the total (payBreakdown()).
 */
function Breakdown({ rows, total }: { rows: PayBreakdownRow[]; total: number }) {
  const copy = PARENT_COPY.fees;
  if (rows.length === 0) return null;
  const anyConcession = rows.some((r) => r.concession > 0);
  const anyPaid = rows.some((r) => r.paid > 0);
  const cell = "py-2 pr-4 text-right tabular-nums text-text";
  return (
    <div className="mt-4 overflow-x-auto">
      <table className="w-full min-w-[30rem] max-w-[720px] text-left text-[15px]">
        <caption className="pb-1 text-left text-[15px] font-medium text-text">{copy.breakdown}</caption>
        <thead>
          <tr className="text-muted">
            <th scope="col" className="py-2 pr-4 font-medium">{copy.head}</th>
            <th scope="col" className="py-2 pr-4 text-right font-medium">{copy.charge}</th>
            {anyConcession ? <th scope="col" className="py-2 pr-4 text-right font-medium">{copy.concession}</th> : null}
            {anyPaid ? <th scope="col" className="py-2 pr-4 text-right font-medium">{copy.paid}</th> : null}
            <th scope="col" className="py-2 text-right font-medium">{copy.toPay}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {rows.map((r) => (
            <tr key={r.headId}>
              <th scope="row" className="py-2 pr-4 font-normal text-text">{r.head}</th>
              <td className={cell}>{formatRupees(r.charge)}</td>
              {anyConcession ? <td className={cell}>{r.concession > 0 ? `− ${formatRupees(r.concession)}` : formatRupees(0)}</td> : null}
              {anyPaid ? <td className={cell}>{r.paid > 0 ? `− ${formatRupees(r.paid)}` : formatRupees(0)}</td> : null}
              <td className="py-2 text-right tabular-nums text-text">{formatRupees(r.toPay)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="border-t border-border">
            <th scope="row" colSpan={2 + (anyConcession ? 1 : 0) + (anyPaid ? 1 : 0)} className="py-2 pr-4 text-left font-medium text-text">
              {copy.totalLabel}
            </th>
            <td className="py-2 text-right font-medium tabular-nums text-text">{formatRupees(total)}</td>
          </tr>
        </tfoot>
      </table>
      {anyPaid ? <p className="mt-1 text-muted text-[14px]">{copy.breakdownHint}</p> : null}
    </div>
  );
}

type Way = "upi" | "bank_transfer";

function PayPanel({
  child,
  fees,
  today,
  onClose,
  onSent,
}: {
  child: ChildRow;
  fees: ChildFees;
  today: string;
  onClose: () => void;
  onSent: (note: string) => void;
}) {
  const copy = PARENT_COPY.fees;
  const owed = useMemo(() => fees.months.filter((m) => m.state === "owed"), [fees.months]);
  const [chosen, setChosen] = useState<string[]>(() => {
    const dueNow = owedByNow(fees.months, today);
    return dueNow.length > 0 ? dueNow : owed.slice(0, 1).map((m) => m.month);
  });
  const [way, setWay] = useState<Way>(fees.ways.upi ? "upi" : "bank_transfer");
  const [note, setNote] = useState<Loaded<string> | null>(null);
  const [qr, setQr] = useState<string | null>(null);
  const [reference, setReference] = useState("");
  const [paidOn, setPaidOn] = useState(today);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const total = owedFor(fees.months, chosen);
  const breakdown = useMemo(() => payBreakdown(fees.months, chosen), [fees.months, chosen]);
  // One payment carries at most 60 heads-and-months (fees_claim_payment()),
  // so a family that ticks more is told before it pays, not after.
  const tooMany = payLineCount(fees.months, chosen) > MAX_PAY_LINES;

  // The note the database makes for these months (NG4127-DEC), so the school
  // can find the payment in its bank statement.
  useEffect(() => {
    let live = true;
    setNote(null);
    if (chosen.length === 0) return;
    void fetchPayNote(child.id, chosen).then((result) => {
      if (live) setNote(result);
    });
    return () => {
      live = false;
    };
  }, [child.id, chosen]);

  const link = fees.ways.upi && note?.ok && total > 0 && !tooMany ? upiPayLink(fees.ways.upi, total, note.value) : null;

  useEffect(() => {
    let live = true;
    setQr(null);
    if (!link) return;
    void QRCode.toDataURL(link, { errorCorrectionLevel: "M", margin: 2, width: 240 }).then(
      (url) => {
        if (live) setQr(url);
      },
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [link]);

  function toggle(month: string, on: boolean) {
    setChosen((now) => (on ? [...new Set([...now, month])].sort() : now.filter((m) => m !== month)));
  }

  async function send() {
    setError(null);
    if (chosen.length === 0) return setError(copy.noMonths);
    if (tooMany) return setError(copy.tooMany);
    setBusy(true);
    // The amount the QR or the note showed, so the server refuses rather than
    // record less when another guardian paid one of these months meanwhile.
    const result = await sendPaid(child.id, { way, reference: reference.trim(), paidOn, months: chosen, amount: total.toFixed(2) });
    setBusy(false);
    if (!result.ok) return setError(result.error);
    onSent(result.value.note);
  }

  const ways = [
    ...(fees.ways.upi ? [{ value: "upi", label: copy.ways.upi }] : []),
    ...(fees.ways.bank ? [{ value: "bank_transfer", label: copy.ways.bank }] : []),
  ];
  const noteText = note === null ? copy.noteLoading : note.ok ? note.value : note.error;
  const idBase = `pay-${child.id}`;

  return (
    <div className="mt-6 max-w-[860px] rounded-md border border-border bg-surface px-6 py-6">
      <h3 className="font-heading font-semibold text-text text-[22px] leading-[1.25]">{copy.payTitle(child.fullName)}</h3>

      <fieldset className="mt-5">
        <legend className="text-[15px] font-medium text-text">{copy.chooseMonths}</legend>
        <div className="mt-2 flex flex-wrap gap-x-6 gap-y-1">
          {owed.map((m) => (
            <label key={m.month} className="flex min-h-[44px] cursor-pointer items-center gap-3 text-[16px] text-text">
              <input
                type="checkbox"
                checked={chosen.includes(m.month)}
                onChange={(e) => toggle(m.month, e.target.checked)}
                disabled={busy}
                className="h-4 w-4 shrink-0 accent-primary focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2"
              />
              <span>
                {monthWords(m.month)} <span className="text-muted tabular-nums">{formatRupees(m.owed)}</span>
              </span>
            </label>
          ))}
        </div>
        <Breakdown rows={breakdown} total={total} />
        <p className="mt-2 font-medium text-text text-[18px]">{copy.total(formatRupees(total))}</p>
        {tooMany ? (
          <p role="alert" className="mt-2 text-[16px] text-error">
            {copy.tooMany}
          </p>
        ) : null}
      </fieldset>

      {ways.length > 1 ? (
        <div className="mt-5 max-w-[28rem]">
          <ChoiceGroup name={`${idBase}-way`} legend={copy.ways.label} options={ways} value={way} onChange={(v) => setWay(v as Way)} readOnly={busy} />
        </div>
      ) : null}

      {chosen.length > 0 && !tooMany ? (
        <div className="mt-6">
          {way === "upi" && fees.ways.upi ? (
            <div className="flex flex-wrap items-start gap-6">
              <div className="flex h-[240px] w-[240px] items-center justify-center rounded-md bg-white">
                {qr ? (
                  // A data URL made in the browser: next/image adds nothing here.
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={qr} width={240} height={240} alt={copy.upiTo(fees.ways.upi.name, fees.ways.upi.upiId)} />
                ) : (
                  <span className="px-4 text-center text-[15px] text-muted">{noteText}</span>
                )}
              </div>
              <div className="min-w-0 max-w-[36ch] space-y-3 text-[16px] leading-[1.55]">
                <p className="text-text">{copy.upiTo(fees.ways.upi.name, fees.ways.upi.upiId)}</p>
                <p className="text-muted">{copy.upiHint(noteText)}</p>
                {link ? (
                  <a
                    href={link}
                    className="inline-flex min-h-[44px] items-center rounded-md border border-edge bg-bg px-4 py-2 text-[15px] font-medium text-text hover:border-muted"
                  >
                    {copy.openApp}
                  </a>
                ) : null}
              </div>
            </div>
          ) : fees.ways.bank ? (
            <div className="space-y-3">
              <dl className="grid max-w-[36rem] grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-[16px]">
                <dt className="text-muted">{copy.holder}</dt>
                <dd className="text-text">{fees.ways.bank.holder}</dd>
                <dt className="text-muted">{copy.account}</dt>
                <dd className="text-text tabular-nums">{fees.ways.bank.account}</dd>
                <dt className="text-muted">{copy.ifsc}</dt>
                <dd className="text-text">{fees.ways.bank.ifsc}</dd>
                {fees.ways.bank.bankName ? (
                  <>
                    <dt className="text-muted">{copy.bank}</dt>
                    <dd className="text-text">{fees.ways.bank.bankName}</dd>
                  </>
                ) : null}
                <dt className="text-muted">{copy.noteLabel}</dt>
                <dd className="font-medium text-text">{noteText}</dd>
              </dl>
              <p className="max-w-[60ch] text-muted text-[16px] leading-[1.55]">{copy.bankHint(noteText)}</p>
            </div>
          ) : null}
        </div>
      ) : null}

      <h4 className="mt-8 font-medium text-text text-[18px]">{copy.afterPaying}</h4>
      <div className="mt-3 flex flex-wrap gap-x-6 gap-y-4">
        <TextField
          id={`${idBase}-reference`}
          label={copy.reference}
          hint={copy.referenceHint}
          value={reference}
          onChange={(e) => setReference(e.target.value)}
          maxLength={40}
          autoComplete="off"
          readOnly={busy}
          width={WIDTH.name}
        />
        <TextField
          id={`${idBase}-paid-on`}
          label={copy.paidOn}
          type="date"
          value={paidOn}
          min={daysBefore(today, 30)}
          max={today}
          onChange={(e) => setPaidOn(e.target.value)}
          readOnly={busy}
          width={WIDTH.date}
        />
      </div>

      {error ? (
        <p role="alert" className="mt-4 text-[16px] text-error">
          {error}
        </p>
      ) : null}

      <div className="mt-6 flex flex-wrap gap-3">
        <Button type="button" busy={busy} onClick={() => void send()}>
          {busy ? copy.sending : copy.sent}
        </Button>
        <Button type="button" variant="secondary" disabled={busy} onClick={onClose}>
          {copy.close}
        </Button>
      </div>
    </div>
  );
}

function Claims({ fees }: { fees: ChildFees }) {
  const copy = PARENT_COPY.fees;
  return (
    <div className="mt-8">
      <h3 className="font-heading font-semibold text-text text-[22px] leading-[1.25]">{copy.claimsTitle}</h3>
      <ul className="mt-4 divide-y divide-border rounded-md border border-border bg-surface">
        {fees.claims.map((c) => (
          <li key={c.id} className="px-5 py-4">
            <p className="text-text text-[16px] leading-[1.5]">
              {copy.claimLine(formatRupees(c.amount), c.way === "upi" ? copy.ways.upi : copy.ways.bank, c.reference, dayWords(c.paidOn))}
            </p>
            <p className="mt-1 text-muted text-[15px]">
              {c.months.map(monthWords).join(", ")} · {copy.claimStates[c.status]}
            </p>
            {c.status === "not_received" && c.statusNote ? (
              <p className="mt-1 text-text text-[15px]">{copy.schoolNote(c.statusNote)}</p>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}
