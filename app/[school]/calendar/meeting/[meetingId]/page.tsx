/**
 * Change a meeting or class (the My calendar plan, pull request 3): the
 * New meeting or class form filled in with the organiser's own meeting,
 * from "Change" on its card in My calendar. Only the organiser reaches it:
 * staff_meetings() answers whom the meeting is theirs, and change_meeting()
 * refuses anyone else, the principal and the admin included. A meeting
 * that is over or cancelled can't be changed, so the page says so and leads
 * back to the calendar. An invitation the organiser can no longer make (a
 * teaching group that has closed) is left out of the form and named there,
 * so the rest can still be saved (readInvitesStanding()).
 */

import Link from "next/link";
import { notFound } from "next/navigation";
import { MEETING_FORM_WORDS as F } from "@/lib/my-calendar/meeting-form";
import { seriesOver } from "@/lib/my-calendar/meetings";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import { isUuid } from "@/lib/school/sessions";
import { staffForPage } from "@/lib/school/staff-actor";
import { readInvitesStanding, readStaffMeetings } from "../../meeting-reads";
import MeetingForm from "../MeetingForm";
import { readMeetingPageFacts } from "../page-facts";

export const metadata = { title: "Change a meeting or class — Rahat" };

export default async function ChangeMeetingPage({ params }: { params: Promise<{ school: string; meetingId: string }> }) {
  const { school, meetingId } = await params;
  if (!isUuid(meetingId)) notFound();
  const actor = await staffForPage(school);
  if (!actor) notFound();
  const meeting = (await readStaffMeetings(actor)).find((m) => m.id === meetingId && m.mine);
  if (!meeting) notFound();
  const facts = await readMeetingPageFacts(actor, meeting.startsOn);
  const back = `/${school}/calendar?on=${meeting.startsOn >= facts.today ? meeting.startsOn : facts.today}`;
  const closed = meeting.cancelledAt !== null ? F.errors.cancelled : seriesOver(meeting, new Date()) ? F.errors.over : null;
  const standing = closed ? { kept: [], gone: [] } : await readInvitesStanding(actor, meeting.invited ?? []);

  return (
    <section className={`${PAGE_GUTTER} py-12 md:py-16`}>
      <Link href={back} className="text-[15px] text-muted hover:text-text underline underline-offset-4 decoration-muted/40">
        {F.back}
      </Link>
      <h1 className="mt-4 font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight break-words">{F.changeTitle(meeting.title)}</h1>
      {closed ? (
        <p className={`mt-3 text-text text-[18px] leading-[1.55] ${PROSE}`}>{closed}</p>
      ) : (
        <>
          <p className={`mt-3 text-muted text-[18px] leading-[1.55] ${PROSE}`}>{F.changeIntro}</p>
          <MeetingForm
            school={school}
            schoolId={actor.schoolId}
            today={facts.today}
            firstDay={meeting.startsOn}
            sessionEnd={facts.sessionEnd}
            closed={facts.closed}
            groups={facts.groups}
            findsChild={facts.findsChild}
            colleagues={facts.colleagues}
            draft={{
              id: meeting.id,
              title: meeting.title,
              startsOn: meeting.startsOn,
              startsAt: meeting.startsAt,
              minutes: meeting.minutes,
              weekdays: meeting.weekdays,
              untilOn: meeting.untilOn,
              link: meeting.link ?? "",
              place: meeting.place ?? "",
              note: meeting.note,
              invites: standing.kept,
              gone: standing.gone,
            }}
          />
        </>
      )}
    </section>
  );
}
