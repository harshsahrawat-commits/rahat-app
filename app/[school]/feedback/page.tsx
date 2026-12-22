import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import FeedbackPictureLink from "@/components/app/FeedbackPictureLink";
import { readFeedbackPictures, withPictures } from "@/lib/feedback/pictures-read";
import { sentFeedback } from "@/lib/feedback/rules";
import { FEEDBACK_WORDS as WORDS } from "@/lib/feedback/words";
import { UPDATES_WORDS } from "@/lib/updates/words";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import { staffForPage } from "@/lib/school/staff-actor";
import { readData } from "@/lib/supabase/read-guard";
import StaffFeedback from "./StaffFeedback";

// Feedback and ideas for every member of staff (docs/adapting-plan.md,
// section 5.8, pull request F1; the owner, 28 November 2026), from its row at
// the foot of the side menu: a box to tell the Rahat team, in their own words,
// what would make Rahat better or what is not working, and what they have
// sent, newest first, each with the picture of the page that went with it until
// its last day (row F1b). A line leads to New updates in Rahat (../updates), what
// the Rahat team has released for the school (F-285).
//
// Only the person's own, read through their own session: the table's one rule
// lets its writer alone read a row (migration 20261201180000), and the Rahat
// team reads a school's through team_feedback(). Nobody at the school, the
// admin and the principal included, reads what anyone sent. The [school]
// layout above has already turned away anyone not of the school.
export const metadata: Metadata = { title: `${WORDS.heading} — Rahat` };

export default async function FeedbackPage({ params }: { params: Promise<{ school: string }> }) {
  const { school } = await params;
  const actor = await staffForPage(school);
  if (!actor) notFound();

  const rows =
    readData(
      await actor.supabase
        .from("feedback_to_rahat")
        .select("id, words, sent_at")
        .eq("school_id", actor.schoolId)
        .eq("written_by", actor.userId)
        .eq("side", "staff")
        .order("sent_at", { ascending: false })
        .limit(200),
    ) ?? [];
  const sent = sentFeedback(withPictures(rows, await readFeedbackPictures(actor.supabase, rows.map((r) => r.id))));

  return (
    <div className={`${PAGE_GUTTER} py-8 sm:py-12`}>
      <h1 className="font-heading font-semibold text-text text-[32px] leading-[1.15]">{WORDS.heading}</h1>
      <p className={`mt-3 text-muted text-[18px] leading-[1.55] ${PROSE}`}>{WORDS.intro}</p>
      <p className={`mt-3 text-muted text-[18px] leading-[1.55] ${PROSE}`}>
        {`${WORDS.aboutSchool} `}
        <Link href={`/${school}/messages`} className="text-primary underline underline-offset-4 hover:text-primary-hover">
          {WORDS.messages}
        </Link>
        .
      </p>
      <p className={`mt-3 text-muted text-[18px] leading-[1.55] ${PROSE}`}>
        {`${UPDATES_WORDS.fromFeedback} `}
        <Link href={`/${school}/updates`} className="text-primary underline underline-offset-4 hover:text-primary-hover">
          {UPDATES_WORDS.fromFeedbackLink}
        </Link>
        .
      </p>
      <div className="mt-10 grid gap-x-16 gap-y-12 xl:grid-cols-[minmax(0,6fr)_minmax(0,5fr)]">
        <section aria-label={WORDS.label} className="min-w-0">
          <StaffFeedback school={school} />
        </section>
        <section aria-labelledby="feedback-sent" className="min-w-0">
          <h2 id="feedback-sent" className="font-heading text-[24px] font-semibold leading-[1.25] tracking-tight text-text">
            {WORDS.sentTitle}
          </h2>
          {sent.length === 0 ? (
            <p className="mt-4 text-[18px] leading-[1.55] text-muted">{WORDS.sentNone}</p>
          ) : (
            <ul className="mt-4 flex flex-col gap-4">
              {sent.map((s) => (
                <li key={s.id} className="rounded-xl border border-border bg-surface p-5">
                  <p className="text-[15px] text-muted">{WORDS.sentOn(s.sentOn)}</p>
                  <p className="mt-2 whitespace-pre-line text-[18px] leading-[1.55] text-text">{s.words}</p>
                  {s.picture ? <FeedbackPictureLink picture={s.picture} /> : null}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
