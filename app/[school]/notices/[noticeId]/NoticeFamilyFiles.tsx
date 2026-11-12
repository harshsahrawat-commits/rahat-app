import type { NoticeFamilyFiles as Files } from "@/lib/documents/signing/family-file-reads";
import { NOTICE_FAMILY_FILES_WORDS as w } from "@/lib/documents/words";
import { sentInWords } from "@/lib/notices/compose";
import { PROSE } from "@/lib/page-frame";

const LINK = "inline-flex min-h-[44px] items-center text-[16px] text-primary underline underline-offset-4 decoration-primary/40 hover:decoration-primary";

/** The day of an ISO time in India, in words: "12 November 2026". */
const dayOf = (iso: string) => sentInWords(iso).replace(/ at .*$/, "");

/**
 * The file a notice to parents asks each family for, on the notice's page for
 * its sender and the admin (the signing tail's S6): how many of the families
 * it reached have uploaded it, and each family's newest upload by the child's
 * name and day, to download (through /api/notices/<id>/files/<row>). The
 * families still to upload stay under "Families who haven't done it". Read by
 * lib/documents/signing/family-file-reads.ts.
 */
export default function NoticeFamilyFiles({
  files,
  noticeId,
  schoolId,
  recipients,
}: {
  files: Files;
  noticeId: string;
  schoolId: string;
  recipients: number;
}) {
  const { asksFile, uploads } = files;
  return (
    <section aria-labelledby="notice-family-files" className={`mt-10 rounded-md border border-border bg-surface p-5 sm:p-6 space-y-4 ${PROSE}`}>
      <h2 id="notice-family-files" className="font-heading font-semibold text-text text-[22px] leading-[1.25]">
        {w.heading}
      </h2>
      <p className="text-[15px] leading-[1.5] text-muted">{w.asks(asksFile)}</p>
      <p className="text-[18px] leading-[1.5] text-text">{w.count(uploads.length, recipients)}</p>
      {uploads.length > 0 ? (
        <ul className="divide-y divide-border border-y border-border">
          {uploads.map((u) => (
            <li key={u.rowId} className="flex flex-wrap items-center gap-x-6 gap-y-1 py-3">
              <div className="min-w-0 flex-1">
                <p className="text-[16px] leading-[1.4] text-text">{u.name ?? w.unnamed}</p>
                <p className="mt-0.5 text-[15px] leading-[1.5] text-muted">
                  {u.fileName} · {w.line(dayOf(u.givenAt))}
                </p>
              </div>
              <a href={`/api/notices/${noticeId}/files/${u.rowId}?school=${schoolId}`} aria-label={`${w.download}: ${u.name ?? w.unnamed}`} className={LINK}>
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
