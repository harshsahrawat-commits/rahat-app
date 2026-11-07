/**
 * New meeting or class (the My calendar plan, pull request 3; the owner's
 * answers of 7 November 2026): a member of staff sets up an online meeting
 * or class with a pasted joining link, or one in a room, once or weekly,
 * and invites colleagues and families (../MeetingForm.tsx). "+ New" on My
 * calendar opens it with the day shown there (?on=), when that is today or
 * later. Every member of staff may set one up; whom they may invite is the
 * database's to say (meeting_audiences(), add_meeting()).
 */

import Link from "next/link";
import { notFound } from "next/navigation";
import { isValidISODate } from "@/lib/dates";
import { MEETING_FORM_WORDS as F } from "@/lib/my-calendar/meeting-form";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import { staffForPage } from "@/lib/school/staff-actor";
import MeetingForm from "../MeetingForm";
import { readMeetingPageFacts } from "../page-facts";

export const metadata = { title: "New meeting or class — Rahat" };

export default async function NewMeetingPage({ params, searchParams }: { params: Promise<{ school: string }>; searchParams: Promise<{ on?: string | string[] }> }) {
  const { school } = await params;
  const { on } = await searchParams;
  const actor = await staffForPage(school);
  if (!actor) notFound();
  const facts = await readMeetingPageFacts(actor);
  const firstDay = typeof on === "string" && isValidISODate(on) && on >= facts.today ? on : facts.today;

  return (
    <section className={`${PAGE_GUTTER} py-12 md:py-16`}>
      <Link href={`/${school}/calendar?on=${firstDay}`} className="text-[15px] text-muted hover:text-text underline underline-offset-4 decoration-muted/40">
        {F.back}
      </Link>
      <h1 className="mt-4 font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight">{F.newTitle}</h1>
      <p className={`mt-3 text-muted text-[18px] leading-[1.55] ${PROSE}`}>{F.intro}</p>
      <MeetingForm
        school={school}
        schoolId={actor.schoolId}
        today={facts.today}
        firstDay={firstDay}
        sessionEnd={facts.sessionEnd}
        closed={facts.closed}
        groups={facts.groups}
        findsChild={facts.findsChild}
        colleagues={facts.colleagues}
        draft={null}
      />
    </section>
  );
}
