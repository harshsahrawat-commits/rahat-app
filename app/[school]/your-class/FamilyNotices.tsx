/**
 * "Notices waiting on families" on "Your Class" (requests, R10;
 * docs/communication.md, decision 19): every notice of this session with a
 * deadline that reached the Section's families, whoever sent it, with its
 * words and the families who haven't done it. Where the notice carries a
 * form families sign, the Class teacher may record a slip returned signed in
 * ink beside each family still to sign, a notice the principal sent
 * included (should-have a80, Harsh's option (a), 22 December 2026); the
 * database says whose (paper_form_families(), read with the notices by
 * readClassFamilyNoticesWithSlips() in ./read.ts). Its own file so a test can
 * draw it (family-notices.test.ts).
 */

import { sentInWords } from "@/lib/notices/compose";
import type { PaperFamilies } from "@/lib/documents/signing/paper-forms";
import { isOverdue, WAITING_FAMILIES_WORDS, type ClassFamilyNotice } from "@/lib/notices/waiting-families";
import { PROSE } from "@/lib/page-frame";
import { dayInWords } from "@/lib/school/dates";
import WaitingFamilies from "../notices/WaitingFamilies";

const H2 = "font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight";
const WORDS = WAITING_FAMILIES_WORDS.yourClass;
const dayOf = (iso: string) => sentInWords(iso).replace(/ at .*$/, "");

/**
 * "Notices waiting on families": this session's notices with a deadline that
 * some of the Section's families haven't done, the soonest deadline first,
 * each with its words and those families (decision 19).
 */
export default function FamilyNotices({
  school,
  label,
  notices,
  paper,
  today,
}: {
  school: string;
  label: string;
  notices: ClassFamilyNotice[];
  /** By notice, the waiting families whose slip signed in ink the Class teacher may record. */
  paper: ReadonlyMap<string, PaperFamilies>;
  today: string;
}) {
  return (
    <section aria-labelledby="family-notices" className="mt-12">
      <h2 id="family-notices" className={H2}>
        {WORDS.heading}
      </h2>
      <p className={`mt-1 text-muted text-[15px] ${PROSE}`}>{WORDS.intro(label)}</p>
      {notices.length === 0 ? (
        <p className={`mt-3 text-text text-[18px] ${PROSE}`}>{WORDS.none(label)}</p>
      ) : (
        <ul className="mt-4 flex max-w-[80rem] flex-col divide-y divide-border rounded-md border border-border bg-surface px-5 sm:px-6">
          {notices.map((n) => {
            const day = dayInWords(n.dueOn) ?? n.dueOn;
            const late = isOverdue(n.dueOn, today);
            return (
              <li key={n.id} className="grid gap-x-12 gap-y-4 py-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
                <div className="min-w-0 space-y-1">
                  <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="text-[18px] font-semibold text-text">{n.title}</span>
                    {n.urgent ? (
                      <span className="inline-flex items-center gap-1.5 text-[15px] font-semibold text-error">
                        <span aria-hidden="true" className="size-2 rounded-full bg-error" />
                        {WORDS.urgent}
                      </span>
                    ) : null}
                  </p>
                  <p className="text-[15px] leading-[1.5] text-muted">{WORDS.from(n.senderName, n.audienceLabel, sentInWords(n.sentAt))}</p>
                  <p className={`text-[15px] leading-[1.5] ${late ? "font-medium text-error" : "text-text"}`}>{late ? WORDS.overdue(day) : WORDS.due(day)}</p>
                  <p className="text-[18px] leading-[1.5] text-text tabular-nums">{WORDS.left(n.families - n.done, n.families, label)}</p>
                  {n.remindedAt ? <p className="text-[15px] leading-[1.5] text-muted">{WORDS.reminded(n.senderName, dayOf(n.remindedAt))}</p> : null}
                  <details className="pt-1">
                    <summary className="cursor-pointer text-[15px] font-medium text-text underline decoration-muted/40 underline-offset-4">{WORDS.read}</summary>
                    <p className={`mt-2 whitespace-pre-line text-[16px] leading-[1.6] text-text ${PROSE}`}>{n.body || WORDS.noText}</p>
                  </details>
                </div>
                <div className="min-w-0">
                  <WaitingFamilies school={school} families={n.waiting} grouped={false} canMessage={() => true} paper={paper.has(n.id) ? { noticeId: n.id, families: paper.get(n.id)! } : null} />
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
