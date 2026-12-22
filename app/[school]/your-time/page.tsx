import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import { questionStatus, YOUR_TIME_DOWNLOADS, YOUR_TIME_WORDS as words } from "@/lib/leaving/your-time-words";
import { formatRupees, monthSlug, monthWords, paidWords, rupees } from "@/lib/pay/payslip";
import { readMyMonths } from "@/lib/pay/reads";
import { RELIEVING_WORDS } from "@/lib/leaving/relieving-letter";
import { readMyRelievingLetters } from "@/lib/leaving/relieving-letter-read";
import { PAY_WORDS } from "@/lib/pay/words";
import { onStaffLists } from "@/lib/requests/messages";
import { readRequests, staffMe } from "@/lib/requests/read";
import { dayInWords } from "@/lib/school/dates";
import { leaverForPage, type LeaverActor } from "@/lib/school/leaver-actor";
import { readData } from "@/lib/supabase/read-guard";
import { AskOfficeForm, FileDownload, RahatFileDownload } from "./YourTimeForms";

// "Your time at the school" (the leaving plan, Part 9 and check 8; Harsh's
// answers of 29 November 2026): the one page a member of staff sees in the
// days after their last day, while the school's leaver_access_days last
// (two unless School set-up says otherwise). The [school] layout sends every
// other address of the school here in those days, and shows no side menu,
// no Rahat bar and nothing of any child or colleague.
//
// Four parts, each read through the person's own client, so row-level
// security keeps each to their own (migrations 20261202230000 and
// 20261203090000):
//   * their payslips, each to see and download, as My pay shows them;
//   * their relieving letter, once the school has issued it, to download
//     (L11b): a letter still with the principal for signing is not theirs
//     to read yet;
//   * the files they owned on their last day, to download, read-only: a
//     Rahat document, sheet or presentation as a file, an upload as it was;
//   * writing to the office, the only one they can write to now, and their
//     questions to it since their last day, each to open and write on.
// Later payslips and the relieving letter reach them by email after these
// days (L13).

export const metadata: Metadata = { title: "Your time at the school — Rahat" };

/** One page of rows; PostgREST answers at most 1,000 rows a request. */
const PAGE = 1000;

type FileRow = { id: string; title: string; kind: string; file_id: string | null };

/** The files the leaver may still open, in title order: their own, and those Rahat passed on from them. */
async function readMyFiles(actor: LeaverActor): Promise<FileRow[]> {
  const rows: FileRow[] = [];
  for (let from = 0; ; from += PAGE) {
    const page =
      readData(
        await actor.supabase
          .from("workspace_documents")
          .select("id, title, kind, file_id")
          .eq("school_id", actor.schoolId)
          .eq("is_template", false)
          .is("deleted_at", null)
          .order("title")
          .order("id")
          .range(from, from + PAGE - 1),
      ) ?? [];
    rows.push(...page);
    if (page.length < PAGE) break;
  }
  return rows;
}

export default async function YourTimePage({ params }: { params: Promise<{ school: string }> }) {
  const { school } = await params;
  const actor = await leaverForPage(school);
  if (!actor) notFound();

  const [months, letters, files, questions] = await Promise.all([
    readMyMonths(actor),
    readMyRelievingLetters(actor.supabase, actor.schoolId, actor.staffId),
    readMyFiles(actor),
    // A question their own family wrote from the parent side is not one of their questions to the office here (#934).
    staffMe(actor.supabase, actor.staffId).then(async (me) => (await readRequests(actor.supabase, [actor.schoolId], me)).filter((r) => onStaffLists(r, actor.staffId))),
  ]);
  const day = (iso: string) => dayInWords(iso) ?? iso;

  return (
    <div className={`${PAGE_GUTTER} py-8 sm:py-12`}>
      <h1 className="font-heading font-semibold text-text text-[32px] leading-[1.15]">{words.title(actor.schoolName)}</h1>
      <p className={`mt-3 text-muted text-[18px] leading-[1.55] ${PROSE}`}>{words.intro(day(actor.lastDay), day(actor.until))}</p>

      <section aria-labelledby="your-pay" className="mt-10">
        <h2 id="your-pay" className="text-[24px] font-semibold leading-[1.25] text-text">
          {words.payHeading}
        </h2>
        {months.length === 0 ? (
          <p className={`mt-4 text-[18px] leading-[1.5] text-muted ${PROSE}`}>{words.payEmpty}</p>
        ) : (
          <ul className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
            {months.map((m) => {
              const net = rupees(m.net);
              const label = monthWords(m.month);
              return (
                <li key={m.month} className="flex min-w-0 flex-col rounded-xl border border-border bg-surface p-5">
                  <h3 className="text-[20px] font-semibold leading-[1.25] text-text">{label}</h3>
                  <p className={`mt-1 text-[16px] leading-[1.45] ${m.paid_on ? "text-text" : "text-muted"}`}>{paidWords(m.paid_on, PAY_WORDS.notPaid)}</p>
                  {net !== null ? <p className="mt-3 font-heading text-[24px] font-semibold leading-tight text-text tabular-nums">{formatRupees(net)}</p> : null}
                  <div className="mt-auto pt-3">
                    <a
                      href={`/${school}/your-time/pay/${monthSlug(m.month)}`}
                      aria-label={`${words.seePayslip}, ${label}`}
                      className="inline-flex min-h-[44px] items-center text-[15px] font-medium text-primary underline-offset-4 hover:text-primary-hover hover:underline"
                    >
                      {words.seePayslip}
                    </a>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section aria-labelledby="your-relieving-letter" className="mt-12">
        <h2 id="your-relieving-letter" className="text-[24px] font-semibold leading-[1.25] text-text">
          {RELIEVING_WORDS.yours.heading}
        </h2>
        {letters.length === 0 ? (
          <p className={`mt-4 text-[18px] leading-[1.5] text-muted ${PROSE}`}>{RELIEVING_WORDS.yours.none}</p>
        ) : (
          <ul className="mt-4 divide-y divide-border rounded-xl border border-border bg-surface">
            {letters.map((l) => (
              <li key={l.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
                <span className="min-w-0">
                  <span className="block truncate text-[17px] font-medium text-text">{l.title}</span>
                  <span className="text-[14px] text-muted">{RELIEVING_WORDS.yours.issuedOn(l.number, day(l.issuedOn))}</span>
                </span>
                <RahatFileDownload href={`/api/issued/${l.id}/pdf?school=${actor.schoolId}`} label={RELIEVING_WORDS.yours.download} />
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="your-files" className="mt-12">
        <h2 id="your-files" className="text-[24px] font-semibold leading-[1.25] text-text">
          {words.filesHeading}
        </h2>
        <p className={`mt-2 text-[16px] leading-[1.5] text-muted ${PROSE}`}>{words.filesIntro}</p>
        {files.length === 0 ? (
          <p className={`mt-4 text-[18px] leading-[1.5] text-muted ${PROSE}`}>{words.filesEmpty}</p>
        ) : (
          <ul className="mt-4 divide-y divide-border rounded-xl border border-border bg-surface">
            {files.map((f) => {
              const as = YOUR_TIME_DOWNLOADS[f.kind];
              return (
                <li key={f.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
                  <span className="min-w-0">
                    <span className="block truncate text-[17px] font-medium text-text">{f.title}</span>
                    <span className="text-[14px] text-muted">{words.kinds[f.kind] ?? words.kinds.upload}</span>
                  </span>
                  {as ? (
                    <RahatFileDownload
                      href={`/api/documents/${f.id}/download?school=${actor.schoolId}&as=${as.as}`}
                      label={words.download(as.label)}
                    />
                  ) : f.file_id ? (
                    <FileDownload school={school} fileId={f.file_id} label={words.downloadFile} />
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section aria-labelledby="write-to-office" className="mt-12">
        <h2 id="write-to-office" className="text-[24px] font-semibold leading-[1.25] text-text">
          {words.officeHeading}
        </h2>
        <p className={`mt-2 text-[16px] leading-[1.5] text-muted ${PROSE}`}>{words.officeIntro}</p>
        <AskOfficeForm school={school} />

        <h3 className="mt-10 text-[20px] font-semibold leading-[1.25] text-text">{words.yourQuestions}</h3>
        {questions.length === 0 ? (
          <p className={`mt-3 text-[16px] leading-[1.5] text-muted ${PROSE}`}>{words.noQuestions}</p>
        ) : (
          <ul className="mt-3 divide-y divide-border rounded-xl border border-border bg-surface">
            {questions.map((q) => (
              <li key={q.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
                <span className="min-w-0">
                  <span className="block truncate text-[17px] font-medium text-text">{q.title}</span>
                  <span className="text-[14px] text-muted">
                    {questionStatus(q.state, q.lastMessageSide)} · {day(q.sentOn)}
                  </span>
                </span>
                <a
                  href={`/${school}/your-time/messages/${q.id}`}
                  aria-label={`${words.seeConversation}: ${q.title}`}
                  className="inline-flex min-h-[44px] items-center text-[15px] font-medium text-primary underline-offset-4 hover:text-primary-hover hover:underline"
                >
                  {words.seeConversation}
                </a>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
