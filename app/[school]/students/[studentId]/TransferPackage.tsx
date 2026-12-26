"use client";

/**
 * "School transfer package" on a leaving child's record (L8b of
 * docs/leaving-plan.md, Part 7; docs/leaving.md, "The school transfer
 * package"), for the office and the admin once the child's last day is
 * recorded: the line "Aarav's school transfer package: 4 of 5 ready" and
 * each document that applies, with its number once it stands, or what it
 * still waits on, and which of the child's APAAR ID and PEN the cover page
 * would leave blank. From the last day, "UDISE+ done" says the office
 * marked the child "Left School with TC" in UDISE+, which clears the
 * reminder in Waiting for you (app/actions/transfer-package.ts); once
 * marked, the part says when. Waiting for you's reminder opens this part
 * (#transfer-package).
 *
 * "Email school" (L9, the owner's answer B (a); check 6): once a
 * document is ready, the office types the address the family gave and
 * confirms, and Rahat emails every ready document there
 * (sendTransferPackage()). Each send is listed below it: to which address,
 * when, how many documents and by whom.
 */

import { useState } from "react";
import { markUdiseReleased, sendTransferPackage } from "@/app/actions/transfer-package";
import { TextField, WIDTH } from "@/app/[school]/admin/ui/fields";
import Button from "@/components/ui/Button";
import { checkNewSchoolEmail, coverComing, hasCover, SEND_WORDS, sentLine, type FamilyKeeps } from "@/lib/leaving/send-package";
import { COULDNT_REACH } from "@/lib/documents/words";
import { missingIdsLine, packageLine, packageParts, TRANSFER_WORDS, type PackageRow, type TransferClockState } from "@/lib/leaving/transfer-package";

const H2 = "font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight";
const ALERT = "rounded-md bg-error px-4 py-3 text-[15px] text-on-error";
const H3 = "font-heading font-semibold text-text text-[20px] leading-[1.3]";

/** One time the package was emailed to the new school (transfer_package_sends). */
export type PackageSend = { id: string; toEmail: string; sentAt: string; documents: number; byName: string | null };

export default function TransferPackage({
  school,
  studentId,
  first,
  rows,
  clock,
  udise,
  idsMissing,
  sends,
  familyKeeps,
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
  /** Each time it was emailed to the new school, newest first. */
  sends: PackageSend[];
  /** Until when the family keeps the package in Documents, and whether that day has passed. */
  familyKeeps: FamilyKeeps;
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
      <SendToNewSchool
        school={school}
        studentId={studentId}
        first={first}
        recorded={rows[0]?.recorded ?? false}
        anyReady={parts.some((p) => p.ready)}
        withCover={hasCover(rows)}
        clock={clock}
        lastDay={rows[0]?.last_day ?? ""}
        sends={sends}
        familyKeeps={familyKeeps}
      />
    </section>
  );
}

/** "Email school": the address the family gave, a confirm, and each send so far. */
function SendToNewSchool({
  school,
  studentId,
  first,
  recorded,
  anyReady,
  withCover,
  clock,
  lastDay,
  sends,
  familyKeeps,
}: {
  school: string;
  studentId: string;
  first: string;
  /** Whether the office has recorded his leaving: the package can be sent only then. */
  recorded: boolean;
  anyReady: boolean;
  /** Whether the cover page is printed, so the confirm says what goes. */
  withCover: boolean;
  /** Whether Rahat's clock still makes the cover page, and his last day: what the confirm says of a cover page to come. */
  clock: TransferClockState;
  lastDay: string;
  sends: PackageSend[];
  familyKeeps: FamilyKeeps;
}) {
  const W = SEND_WORDS;
  const [email, setEmail] = useState("");
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  function ask() {
    const checked = checkNewSchoolEmail(email);
    if (!checked.ok) {
      setError(checked.error);
      return;
    }
    setEmail(checked.email);
    setError(null);
    setDone(null);
    setAsking(true);
  }

  async function send() {
    if (busy) return;
    setBusy(true);
    setError(null);
    const result = await sendTransferPackage(school, studentId, email).catch(() => null);
    setBusy(false);
    setAsking(false);
    if (result?.ok) {
      if (!result.recorded) {
        // It went, but is not listed below: say so where it stays, so nobody sends it twice.
        setDone(W.sentNotKept(email, result.sent));
        setEmail("");
        return;
      }
      // A plain move, not a refresh: Next.js 15.5 can keep a page's old content after a server action's refresh (#252).
      // The send then shows in the list below.
      window.location.reload();
      return;
    }
    setError(result ? result.error : COULDNT_REACH);
  }

  return (
    <div className="mt-8 flex max-w-[60rem] flex-col gap-3">
      <h3 className={H3}>{W.heading}</h3>
      {!recorded ? (
        <p className="text-[15px] text-muted">{SEND_WORDS.errors.notRecorded}</p>
      ) : anyReady ? (
        <>
          <p className="max-w-[70ch] text-[15px] leading-[1.55] text-muted">{W.explain(first, familyKeeps)}</p>
          <div className="flex flex-wrap items-end gap-3">
            <TextField
              id="transfer-new-school-email"
              label={W.email}
              type="email"
              value={email}
              maxLength={254}
              readOnly={busy || asking}
              width={WIDTH.wide}
              onChange={(e) => {
                setEmail(e.target.value);
                setError(null);
                setDone(null);
              }}
            />
            {asking ? null : (
              <div>
                <Button type="button" onClick={ask} disabled={busy || email.trim() === ""}>
                  {W.send}
                </Button>
              </div>
            )}
          </div>
          {asking ? (
            <div className="flex flex-col gap-3 rounded-md border border-edge bg-bg px-4 py-3">
              <p className="text-[15px] leading-[1.55] text-text">{withCover ? W.confirm(email) : W.confirmNoCover(email, coverComing(clock, lastDay, new Date()))}</p>
              <div className="flex flex-wrap gap-3">
                <Button type="button" onClick={() => void send()} disabled={busy}>
                  {busy ? W.sending : W.yes}
                </Button>
                <Button type="button" variant="secondary" onClick={() => setAsking(false)} disabled={busy}>
                  {W.no}
                </Button>
              </div>
            </div>
          ) : null}
        </>
      ) : (
        <p className="text-[15px] text-muted">{W.nothingReady}</p>
      )}
      {done ? (
        <p role="status" className="text-[15px] text-text">
          {done}
        </p>
      ) : null}
      {error ? (
        <p role="alert" className={ALERT}>
          {error}
        </p>
      ) : null}
      {sends.length > 0 ? (
        <ul className="flex flex-col gap-1">
          {sends.map((s) => (
            <li key={s.id} className="text-[15px] text-muted">
              {sentLine(s)}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
