"use client";

/**
 * A month's list on Salaries with Tick paid (docs/pay.md; group 2's salary
 * flow, pull request 3; the owner's 2a of 15 November 2026): everyone on the
 * staff that month, each with a box to choose them, their status, their net
 * pay and the way to their payslip; under it, the pay day and "Tick paid" or
 * "Mark unpaid" for everyone chosen. The rows come from the page,
 * read and put into words on the server; this only holds the choice and
 * sends it to tickPay() (app/actions/pay.ts) with a key that names the save,
 * so the same save sent again after an answer that never came is recorded
 * once (mark_pay()).
 *
 * With seeOnly, for someone the admin gave "See salaries" (audit F-017,
 * b22), it is the same list with no boxes and nothing under it: they read
 * every row and payslip and record nothing, as the database holds it
 * (mark_pay() asks schools_i_pay()).
 */

import { useId, useRef, useState } from "react";
import { tickPay } from "@/app/actions/pay";
import Button from "@/components/ui/Button";
import { SALARIES_WORDS as words } from "@/lib/pay/salaries-words";

export type TickRow = {
  staffId: string;
  name: string;
  /** "Employee code E-014", or null. */
  code: string | null;
  /** "Paid on 1 November 2026", "Not paid yet" or "Nothing recorded". */
  status: string;
  paid: boolean;
  /** "₹42,000", or null. */
  net: string | null;
  addsUp: boolean;
  /** The person's payslip page for the month, when something is recorded. */
  href: string | null;
};

export default function TickPaid({
  slug,
  month,
  rows,
  days,
  seeOnly = false,
}: {
  slug: string;
  /** The month's address word, "2026-10". */
  month: string;
  rows: TickRow[];
  days: { min: string; max: string; start: string };
  /** The list alone, with no boxes and no Tick paid: for someone who sees salaries and records none. */
  seeOnly?: boolean;
}) {
  const [chosen, setChosen] = useState<Set<string>>(() => new Set());
  const [paidOn, setPaidOn] = useState(days.start);
  // The key of the save in hand: the same month, people, day and button sent
  // again (after "Couldn't save just now", when the save may have reached the
  // database) keep it, so the database records the save once; anything else
  // is a new save with a new key. A save that answered is over.
  const attempt = useRef<{ key: string; what: string } | null>(null);
  // Which button's save is in hand: both refuse a press, the pressed one says so.
  const [busy, setBusy] = useState<"paid" | "unpaid" | null>(null);
  const [said, setSaid] = useState<{ ok: boolean; text: string } | null>(null);
  const dayId = useId();

  const all = rows.length > 0 && chosen.size === rows.length;
  function choose(id: string, on: boolean) {
    setChosen((was) => {
      const next = new Set(was);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  async function save(paid: boolean) {
    if (chosen.size === 0) {
      setSaid({ ok: false, text: words.chooseFirst });
      return;
    }
    if (paid && paidOn === "") {
      setSaid({ ok: false, text: words.chooseDay });
      return;
    }
    const staffIds = [...chosen].sort();
    const day = paid ? paidOn : null;
    const what = JSON.stringify([month, staffIds, day]);
    setBusy(paid ? "paid" : "unpaid");
    setSaid(null);
    try {
      if (attempt.current?.what !== what) attempt.current = { key: crypto.randomUUID(), what };
      const result = await tickPay(slug, { month, key: attempt.current.key, staffIds, paidOn: day });
      if (result.ok) {
        setSaid({ ok: true, text: [words.saved(result.changed, result.already), result.emailNote].filter(Boolean).join(" ") });
        setChosen(new Set());
        attempt.current = null;
      } else {
        setSaid({ ok: false, text: result.error });
      }
    } catch {
      setSaid({ ok: false, text: words.couldntSave });
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="mt-8">
      <div className="overflow-x-auto rounded-xl border border-border bg-surface">
        <table className="w-full border-collapse text-[18px] leading-[1.45]">
          <thead>
            <tr className="text-left text-[15px] text-muted">
              {seeOnly ? null : (
                <th scope="col" className="w-[56px] py-3 pl-5 pr-2">
                  <input
                    type="checkbox"
                    className="size-5 cursor-pointer accent-primary"
                    aria-label={words.chooseAll}
                    checked={all}
                    onChange={(e) => setChosen(e.target.checked ? new Set(rows.map((r) => r.staffId)) : new Set())}
                  />
                </th>
              )}
              <th scope="col" className={`py-3 pr-4 font-medium ${seeOnly ? "pl-5" : ""}`}>
                {words.name}
              </th>
              <th scope="col" className="py-3 pr-4 font-medium">
                {words.status}
              </th>
              <th scope="col" className="py-3 pr-4 text-right font-medium">
                {words.net}
              </th>
              <th scope="col" className="py-3 pr-5">
                <span className="sr-only">{words.seePayslip}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.staffId} className="border-t border-border">
                {seeOnly ? null : (
                  <td className="py-3 pl-5 pr-2 align-top">
                    <input
                      type="checkbox"
                      className="mt-1 size-5 cursor-pointer accent-primary"
                      aria-label={words.choose(r.name)}
                      checked={chosen.has(r.staffId)}
                      onChange={(e) => choose(r.staffId, e.target.checked)}
                    />
                  </td>
                )}
                <td className={`py-3 pr-4 align-top text-text ${seeOnly ? "pl-5" : ""}`}>
                  {r.name}
                  {r.code ? <span className="block text-[15px] text-muted">{r.code}</span> : null}
                </td>
                <td className={`py-3 pr-4 align-top ${r.paid ? "text-text" : "text-muted"}`}>
                  {r.status}
                  {!r.addsUp ? <span className="block text-[15px] font-medium text-error">{words.doesNotAddUp}</span> : null}
                </td>
                <td className="py-3 pr-4 text-right align-top tabular-nums whitespace-nowrap text-text">{r.net ?? ""}</td>
                <td className="py-3 pr-5 text-right align-top whitespace-nowrap">
                  {r.href ? (
                    <a
                      href={r.href}
                      aria-label={`${words.seePayslip}, ${r.name}`}
                      className="text-[15px] font-medium text-primary underline-offset-4 hover:text-primary-hover hover:underline"
                    >
                      {words.seePayslip}
                    </a>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {seeOnly ? null : (
        <>
          <div className="mt-6 flex flex-wrap items-end gap-4">
            <Button type="button" variant="secondary" onClick={() => setChosen(new Set(rows.filter((r) => !r.paid).map((r) => r.staffId)))}>
              {words.chooseUnpaid}
            </Button>
            <p className="min-h-[44px] content-center text-[15px] text-muted" aria-live="polite">
              {words.chosen(chosen.size)}
            </p>
          </div>

          <div className="mt-6 flex flex-wrap items-end gap-4">
            <label htmlFor={dayId} className="flex flex-col gap-1">
              <span className="text-[15px] font-medium text-text">{words.paidOn}</span>
              <input
                id={dayId}
                type="date"
                value={paidOn}
                min={days.min}
                max={days.max}
                required
                aria-describedby={`${dayId}-hint`}
                onChange={(e) => setPaidOn(e.target.value)}
                className="min-h-[44px] rounded-md border border-edge bg-bg px-4 py-2 text-[18px] text-text focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2"
              />
            </label>
            <Button type="button" busy={busy !== null} onClick={() => void save(true)}>
              {busy === "paid" ? words.saving : words.tickPaid}
            </Button>
            <Button type="button" variant="secondary" busy={busy !== null} onClick={() => void save(false)}>
              {busy === "unpaid" ? words.saving : words.untick}
            </Button>
            <p id={`${dayId}-hint`} className="w-full text-[15px] text-muted">
              {words.paidOnHint}
            </p>
          </div>
          <p role={said && !said.ok ? "alert" : "status"} className={`mt-3 min-h-[1.5em] text-[16px] leading-[1.5] ${said && !said.ok ? "text-error" : "text-text"}`}>
            {said?.text}
          </p>
        </>
      )}
    </div>
  );
}
