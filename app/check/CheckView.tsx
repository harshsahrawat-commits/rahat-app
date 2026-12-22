/**
 * The public check page's frame and answer (the documents' core, pull request
 * 10, part a; mock-up https://claude.ai/artifact/WTtkEQLemC2prGiL4zw9bZ,
 * picture 4): Rahat's name, the question, the answer for a code when there
 * is one, and the box to type a code. No sign-in, no script: the box is a
 * plain form that asks /check?code=…, which goes on to /check/<code>.
 *
 * Made for phones first, since most people open it by scanning the QR, and
 * usable on a laptop, like the public admission form.
 *
 * A document sent for signing has its number before it is issued, so the
 * page says "Being signed, not issued yet" or "Withdrawn before it was
 * issued" for one that never completed, and lists a form's signed copies
 * under a valid one (the signing tail's S2). A fee certificate for income tax
 * that no longer stands says "No longer valid" (docs/fees.md, part 9).
 */

import type { CheckAnswer } from "@/lib/documents/check";
import { CHECK_WORDS as w } from "@/lib/documents/words";
import { dayInWords } from "@/lib/school/dates";

export default function CheckView({ answer, typed }: { answer: CheckAnswer | null; typed?: string }) {
  return (
    <main className="min-h-[100dvh] px-4 py-10 sm:px-6 sm:py-14">
      <div className="mx-auto flex w-full max-w-[640px] flex-col gap-6">
        <p className="font-wordmark text-[24px] font-semibold text-primary">Rahat</p>
        <h1 className="font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight">{w.title}</h1>
        {answer ? <Answer answer={answer} /> : <p className="text-[18px] leading-[1.55] text-muted">{w.intro}</p>}
        <form action="/check" method="get" className="flex flex-col gap-2">
          <label htmlFor="check-code" className="text-[15px] font-medium text-text">
            {answer ? w.another : w.code}
          </label>
          <div className="flex flex-wrap gap-3">
            <input
              id="check-code"
              name="code"
              defaultValue={typed ?? ""}
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              maxLength={64}
              aria-describedby="check-code-hint"
              className="min-h-[48px] w-full max-w-[22rem] rounded-md border border-edge bg-sheet px-3 text-[18px] tracking-[0.08em] text-text focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2"
            />
            <button
              type="submit"
              className="min-h-[48px] rounded-md bg-primary px-5 text-[16px] font-medium text-on-primary hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2"
            >
              {w.check}
            </button>
          </div>
          <p id="check-code-hint" className="text-[15px] text-muted">
            {w.codeHint}
          </p>
        </form>
        <p className="text-[15px] leading-[1.55] text-muted">{w.privacy}</p>
      </div>
    </main>
  );
}

function Answer({ answer }: { answer: CheckAnswer }) {
  if (answer.state === "not_a_code" || answer.state === "not_found" || answer.state === "failed") {
    const said = answer.state === "not_a_code" ? w.notACode : answer.state === "not_found" ? w.notFound : w.failed;
    return (
      <p role={answer.state === "failed" ? "alert" : "status"} className="rounded-md bg-surface px-4 py-3 text-[17px] leading-[1.5] text-text">
        {said}
      </p>
    );
  }
  if (answer.state === "waiting" || answer.state === "withdrawn" || answer.state === "lapsed") {
    // Sent for signing: numbered and dated, but never issued unless everyone signs. Or a fee certificate that was issued and no longer stands.
    const [verdict, hint, dated] =
      answer.state === "waiting" ? [w.waiting, w.waitingHint, w.numbered] : answer.state === "withdrawn" ? [w.withdrawn, w.withdrawnHint, w.numbered] : [w.lapsed, w.lapsedHint, w.issuedOn];
    return (
      <section aria-labelledby="check-verdict" className="flex flex-col gap-4 rounded-md border border-border bg-sheet p-5">
        <p id="check-verdict" className="flex items-center gap-3 text-[22px] font-semibold text-text">
          <span aria-hidden="true" className="h-4 w-4 flex-none rounded-full border-[3px] border-edge" />
          {verdict}
        </p>
        <dl className="grid grid-cols-[max-content_1fr] gap-x-5 gap-y-2 text-[17px]">
          <dt className="text-muted">{w.school}</dt>
          <dd className="text-text">{answer.schoolName}</dd>
          <dt className="text-muted">{w.kind}</dt>
          <dd className="text-text">{w.kinds[answer.kind] ?? answer.kind}</dd>
          <dt className="text-muted">{w.number}</dt>
          <dd className="text-text tabular-nums">{answer.number}</dd>
          <dt className="text-muted">{dated}</dt>
          <dd className="text-text">{dayInWords(answer.issuedOn) ?? answer.issuedOn}</dd>
        </dl>
        <p className="text-[15px] leading-[1.55] text-muted">{hint}</p>
      </section>
    );
  }
  const valid = answer.state === "valid";
  return (
    <section aria-labelledby="check-verdict" className="flex flex-col gap-4 rounded-md border border-border bg-sheet p-5">
      <p id="check-verdict" className="flex items-center gap-3 text-[22px] font-semibold text-text">
        <span aria-hidden="true" className={`h-4 w-4 flex-none rounded-full ${valid ? "bg-primary" : "border-[3px] border-edge"}`} />
        {valid ? w.valid : w.replaced}
      </p>
      <dl className="grid grid-cols-[max-content_1fr] gap-x-5 gap-y-2 text-[17px]">
        <dt className="text-muted">{w.school}</dt>
        <dd className="text-text">{answer.schoolName}</dd>
        <dt className="text-muted">{w.kind}</dt>
        <dd className="text-text">{w.kinds[answer.kind] ?? answer.kind}</dd>
        <dt className="text-muted">{w.number}</dt>
        <dd className="text-text tabular-nums">{answer.number}</dd>
        <dt className="text-muted">{w.issuedOn}</dt>
        <dd className="text-text">{dayInWords(answer.issuedOn) ?? answer.issuedOn}</dd>
        {answer.replacedBy ? (
          <>
            <dt className="text-muted">{w.replacedBy}</dt>
            <dd className="text-text tabular-nums">{answer.replacedBy}</dd>
          </>
        ) : null}
      </dl>
      <p className="text-[15px] leading-[1.55] text-muted">{valid ? w.compare : w.askNewer}</p>
      {answer.signedCopies.length > 0 ? (
        <div className="flex flex-col gap-2 border-t border-border pt-4">
          <h2 className="text-[17px] font-semibold text-text">{w.signedCopies}</h2>
          <p className="text-[15px] leading-[1.55] text-muted">{w.signedCopiesHint}</p>
          <ul className="flex flex-col gap-2">
            {answer.signedCopies.map((c) => (
              <li key={c.sha256} className="flex flex-col rounded-md bg-surface px-3 py-2 text-[15px]">
                <span className="text-text">{w.signedCopy(dayInWords(c.completedOn) ?? c.completedOn)}</span>
                <span className="text-muted">
                  {w.fingerprint}: <span className="break-all font-mono text-[13px]">{c.sha256}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}
