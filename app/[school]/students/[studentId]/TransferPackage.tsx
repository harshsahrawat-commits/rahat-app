"use client";

/**
 * "School transfer package" on a leaving child's record (L8b of
 * docs/leaving-plan.md, Part 7; docs/leaving.md, "The school transfer
 * package"), for the office and the admin once the child's last day is
 * recorded: the line "Aarav's school transfer package: 4 of 5 ready" and
 * each document that applies, with its number once it stands, or what it
 * still waits on, and which of the child's APAAR ID and PEN the cover page
 * would leave blank. From the last day, "Marked in UDISE+" says the office
 * marked the child "Left School with TC" in UDISE+, which clears the
 * reminder in Waiting for you (app/actions/transfer-package.ts); once
 * marked, the part says when. Waiting for you's reminder opens this part
 * (#transfer-package).
 */

import { useState } from "react";
import { markUdiseReleased } from "@/app/actions/transfer-package";
import Button from "@/components/ui/Button";
import { COULDNT_REACH } from "@/lib/documents/words";
import { missingIdsLine, packageLine, packageParts, TRANSFER_WORDS, type PackageRow, type TransferClockState } from "@/lib/leaving/transfer-package";

const H2 = "font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight";
const ALERT = "rounded-md bg-error px-4 py-3 text-[15px] text-on-error";

export default function TransferPackage({
  school,
  studentId,
  first,
  rows,
  clock,
  udise,
  idsMissing,
}: {
  school: string;
  studentId: string;
  first: string;
  rows: PackageRow[];
  /** Whether Rahat's clock will still make the progress record and cover page. */
  clock: TransferClockState;
  /** "waiting": from the last day until marked; { on }: marked that day; null: before the last day. */
  udise: "waiting" | { on: string } | null;
  /** Which of "apaar" and "pen" the school has none of, while the cover page is still to come. */
  idsMissing: string[];
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const parts = packageParts(rows, clock);
  const words = TRANSFER_WORDS.udise;
  const missing = missingIdsLine(first, idsMissing);

  async function mark() {
    if (busy) return;
    setBusy(true);
    setError(null);
    const done = await markUdiseReleased(school, studentId).catch(() => null);
    if (done?.ok) {
      // A plain move, not a refresh: Next.js 15.5 can keep a page's old content after a server action's refresh (#252).
      window.location.reload();
      return;
    }
    setBusy(false);
    setError(done ? done.error : COULDNT_REACH);
  }

  return (
    <section id="transfer-package" aria-labelledby="child-transfer-package" className="mt-10 scroll-mt-24">
      <h2 id="child-transfer-package" className={H2}>
        {TRANSFER_WORDS.heading}
      </h2>
      <p className="mt-2 text-[17px] leading-[1.5] text-text">{packageLine(first, rows)}</p>
      <ul className="mt-4 flex max-w-[60rem] flex-col divide-y divide-edge rounded-md border border-edge bg-bg">
        {parts.map((p) => (
          <li key={p.part} className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 px-4 py-3">
            <span className="text-[16px] font-medium text-text">{p.name}</span>
            <span className={p.ready ? "text-[15px] text-text" : "text-[15px] text-muted"}>{p.state}</span>
          </li>
        ))}
      </ul>
      {missing ? <p className="mt-3 max-w-[70ch] text-[15px] leading-[1.55] text-muted">{missing}</p> : null}
      {udise === "waiting" ? (
        <div className="mt-4 flex max-w-[60rem] flex-col gap-3">
          <p className="text-[15px] leading-[1.55] text-muted">{words.ask(first)}</p>
          <div>
            <Button type="button" onClick={() => void mark()} disabled={busy}>
              {words.done}
            </Button>
          </div>
          {error ? (
            <p role="alert" className={ALERT}>
              {error}
            </p>
          ) : null}
        </div>
      ) : udise ? (
        <p className="mt-4 text-[15px] text-muted">{words.doneOn(udise.on)}</p>
      ) : null}
    </section>
  );
}
