import { FAMILY_SIGNING_WORDS, NOTICE_CONSENTS_WORDS as w } from "@/lib/documents/words";
import { consentTally, type NoticeConsents as Consents } from "@/lib/documents/signing/notice-forms";
import { sentInWords } from "@/lib/notices/compose";
import { PROSE } from "@/lib/page-frame";
import PaperSlip from "../PaperSlip";

const LINK = "inline-flex min-h-[44px] items-center text-[16px] text-primary underline underline-offset-4 decoration-primary/40 hover:decoration-primary";

/** The day of an ISO time in India, in words: "12 November 2026". */
const dayOf = (iso: string) => sentInWords(iso).replace(/ at .*$/, "");

/** "I give consent", or both answers of a two-signature form in order. */
const answerWords = (answers: readonly string[]) => answers.map((a) => FAMILY_SIGNING_WORDS.answers[a] ?? a).join("; ");

/**
 * The form a notice to families carries, on the notice's page for those who
 * read its attachment (notice_attachments_read): its sender, its holder once
 * the sender has left, the principal and the admin (the signing tail's S4c):
 * the issued document, to download, and, where each family signs it, how many have
 * signed and how they answered, each family's answers by the child's name
 * with their signed copy, or "Signed on paper" with the slip's photo where
 * the school recorded the slip signed in ink (should-have a80). The families
 * still to sign are the notice's "Families who haven't done it", since Done
 * waits for the signature. Beside a family's slip that stands, whoever may
 * record it, while the notice still takes a slip, gets "Signed on paper" again,
 * to correct an answer saved wrong (again, from paper_form_families(), #1779).
 * Read by lib/documents/signing/notice-forms.ts.
 */
export default function NoticeConsents({
  consents,
  schoolId,
  again = null,
}: {
  consents: Consents;
  schoolId: string;
  /** The children whose slip this person may record again on this notice, with the school's address for the panel. */
  again?: { school: string; noticeId: string; students: ReadonlySet<string> } | null;
}) {
  const { issue, familiesSign, copies } = consents;
  const tally = consentTally(copies);
  return (
    <section aria-labelledby="notice-form" className={`mt-10 rounded-md border border-border bg-surface p-5 sm:p-6 space-y-4 ${PROSE}`}>
      <h2 id="notice-form" className="font-heading font-semibold text-text text-[22px] leading-[1.25]">
        {w.heading}
      </h2>
      {issue ? (
        <div>
          <p className="text-[18px] leading-[1.4] text-text">{w.carries(issue.number, issue.title)}</p>
          <a href={`/api/issued/${issue.id}/pdf?school=${schoolId}`} className={LINK}>
            {w.download}
          </a>
        </div>
      ) : null}
      <p className="text-[15px] leading-[1.5] text-muted">{familiesSign ? w.asks(familiesSign) : w.toRead}</p>

      {familiesSign ? (
        <>
          <h3 className="font-heading font-semibold text-text text-[18px] leading-[1.3]">{w.answersHeading}</h3>
          <p className="text-[18px] leading-[1.5] text-text">{w.tally(tally.signed, tally.consent, tally.noConsent, tally.mixed)}</p>
          {tally.started > 0 ? <p className="text-[15px] leading-[1.5] text-text">{w.started(tally.started)}</p> : null}
          {copies.length > 0 ? (
            <ul className="divide-y divide-border border-y border-border">
              {copies.map((c) => (
                <li key={c.copyId} className="flex flex-wrap items-center gap-x-6 gap-y-1 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-[16px] leading-[1.4] text-text">{c.name ?? w.unnamed}</p>
                    <p className="mt-0.5 text-[15px] leading-[1.5] text-muted">
                      {c.completedAt
                        ? `${answerWords(c.answers)} · ${c.paperId ? w.onPaper(dayOf(c.completedAt)) : w.signedOn(dayOf(c.completedAt))}`
                        : w.waiting(c.answers.length, c.needed)}
                    </p>
                  </div>
                  {c.paperId ? (
                    // The photo or scan of the slip signed in ink (should-have a80).
                    <a href={`/api/paper/${c.paperId}?school=${schoolId}`} className={LINK}>
                      {w.photo}
                    </a>
                  ) : c.completedAt ? (
                    <a href={`/api/signed/${c.copyId}/pdf?school=${schoolId}`} className={LINK}>
                      {w.downloadCopy}
                    </a>
                  ) : null}
                  {c.paperId && again?.students.has(c.studentId) ? (
                    <PaperSlip school={again.school} noticeId={again.noticeId} studentId={c.studentId} name={c.name ?? w.unnamed} again />
                  ) : null}
                </li>
              ))}
            </ul>
          ) : null}
          <p className="text-[15px] leading-[1.5] text-muted">{w.waitingHint}</p>
        </>
      ) : null}
    </section>
  );
}
