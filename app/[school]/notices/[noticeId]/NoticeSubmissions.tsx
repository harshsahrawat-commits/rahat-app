import type { NoticeTemplate } from "@/lib/documents/notice-templates";
import { SUBMISSIONS_WORDS as w } from "@/lib/documents/words";
import { sentInWords } from "@/lib/notices/compose";
import { PROSE } from "@/lib/page-frame";

const LINK = "inline-flex min-h-[44px] items-center text-[16px] text-primary underline underline-offset-4 decoration-primary/40 hover:decoration-primary";

/** The day of an ISO time in India, in words: "12 November 2026". */
const dayOf = (iso: string) => sentInWords(iso).replace(/ at .*$/, "");

/**
 * Who has submitted their copy of the template a notice to staff carries, on
 * the notice's page for its sender (the signing tail's S5): how many of
 * those it reached, and each person's newest submission by name and day,
 * with the PDF to download (through /api/notices/<id>/files/<row>). Read by
 * lib/documents/notice-templates.ts.
 */
export default function NoticeSubmissions({
  template,
  noticeId,
  schoolId,
  recipients,
}: {
  template: NoticeTemplate;
  noticeId: string;
  schoolId: string;
  recipients: number;
}) {
  const { title, submissions } = template;
  return (
    <section aria-labelledby="notice-submissions" className={`mt-10 rounded-md border border-border bg-surface p-5 sm:p-6 space-y-4 ${PROSE}`}>
      <h2 id="notice-submissions" className="font-heading font-semibold text-text text-[22px] leading-[1.25]">
        {w.heading}
      </h2>
      <p className="text-[15px] leading-[1.5] text-muted">{w.template(title)}</p>
      <p className="text-[18px] leading-[1.5] text-text">{w.count(submissions.length, recipients)}</p>
      {submissions.length > 0 ? (
        <ul className="divide-y divide-border border-y border-border">
          {submissions.map((s) => (
            <li key={s.rowId} className="flex flex-wrap items-center gap-x-6 gap-y-1 py-3">
              <div className="min-w-0 flex-1">
                <p className="text-[16px] leading-[1.4] text-text">{s.name ?? w.unnamed}</p>
                <p className="mt-0.5 text-[15px] leading-[1.5] text-muted">{w.line(dayOf(s.givenAt))}</p>
              </div>
              <a href={`/api/notices/${noticeId}/files/${s.rowId}?school=${schoolId}`} aria-label={`${w.download}: ${s.name ?? w.unnamed}`} className={LINK}>
                {w.download}
              </a>
            </li>
          ))}
        </ul>
      ) : null}
      <p className="text-[15px] leading-[1.5] text-muted">{w.hint}</p>
    </section>
  );
}
